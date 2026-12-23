import { Injectable, signal, Injector } from '@angular/core';
import { SupabaseService } from '../auth/supabase.service';
import { AuthService } from '../auth/auth.service';
import { TaskService } from './task.service';
import { WorkflowService } from './workflow.service';
import { PlanningService } from './planning.service';
import { PushNotificationService } from '../platform/push-notification.service';
import { Project, ProjectActivity, Task, ProjectMember, ProjectRole, CustomFieldDefinition } from '../../models/project.model';
import { ProjectPermission, hasPermission, assertPermission } from '../../utils/security/permissions.util';
import {
  ProjectTemplateId,
  getProjectTemplateById,
  buildWorkflowsFromTemplate
} from '../../utils/project/project-templates.util';
import { compressImageFile, MAX_ATTACHMENT_FILE_SIZE_BYTES } from '../../utils/ui/image-compressor.util';
import { createSecureInviteToken, verifySecureInviteToken } from '../../utils/security/invite-token.util';
import { validateAndSanitizeProject } from '../../utils/security/data-validator.util';
import { sanitizeLabels } from '../../utils/task/label.util';

@Injectable({
  providedIn: 'root'
})
export class ProjectService {
  projects = signal<Project[]>([]);
  activities = signal<ProjectActivity[]>([]);
  tasks = signal<Task[]>([]);
  activeProject = signal<Project | null>(null);
  explicitBoardProjectId = signal<string | null>(null);
  memberRolesByProject = signal<Record<string, ProjectRole>>({});
  loading = signal<boolean>(false);

  constructor(
    private supabaseService: SupabaseService,
    private authService: AuthService,
    private injector: Injector
  ) {
    this.loadFromStorage();
    this.loadFromSupabase();
  }

  loadFromStorage() {
    localStorage.removeItem('bilo_projects_data');
    const currentUser = this.authService.user();
    if (!currentUser?.id) {
      this.projects.set([]);
      this.activities.set([]);
      this.activeProject.set(null);
      return;
    }

    const cached = localStorage.getItem(`bilo_projects_data_${currentUser.id}`);
    const savedActiveId = localStorage.getItem('bilo_active_project_id');

    if (cached) {
      try {
        const data = JSON.parse(cached);
        if (data.projects && Array.isArray(data.projects) && data.projects.length > 0) {
          const cleanProjects = data.projects
            .map((p: any) => validateAndSanitizeProject(p))
            .filter((p: Project | null): p is Project => p !== null && p.id !== 'proj-default-1');
          this.projects.set(cleanProjects);
          const found = savedActiveId ? cleanProjects.find((p: Project) => p.id === savedActiveId) : null;
          this.activeProject.set(found || cleanProjects[0] || null);
          if (data.activities && Array.isArray(data.activities)) {
            const sanitized = data.activities
              .filter((a: any) => a && typeof a === 'object' && typeof a.action === 'string')
              .map((a: ProjectActivity) => ({
                ...a,
                action: this.sanitizeActivityText(a.action),
                description: this.sanitizeActivityText(a.description || '')
              }));
            this.activities.set(sanitized);
          }
          return;
        }
      } catch (e) {
        console.error('Failed to load local cache', e);
      }
    }

    // Auto-initialize a default workspace for a new user ONLY if no project exists at all
    const defaultProjName = this.getDefaultWorkspaceName();
    const defaultProj: Project = {
      id: 'proj-bilo-main',
      user_id: currentUser.id,
      name: defaultProjName,
      slug: this.generateSlug(defaultProjName),
      description: 'Primary workspace for task management and kanban board',
      status: 'active',
      color: '#06b6d4',
      icon: 'fi fi-rr-folder',
      labels: ['core', 'workspace'],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    this.projects.set([defaultProj]);
    this.activeProject.set(defaultProj);
    this.saveToStorage();
  }

  getDefaultWorkspaceName(): string {
    const userName = this.authService.userName();
    const name = userName && userName.trim() && userName.trim() !== 'User' ? userName.trim() : null;
    if (name) {
      return `${name}'s Workspace`;
    }
    const email = this.authService.userEmail();
    if (email) {
      const emailName = email.split('@')[0];
      if (emailName) {
        const capitalized = emailName.charAt(0).toUpperCase() + emailName.slice(1);
        return `${capitalized}'s Workspace`;
      }
    }
    return `My Workspace`;
  }

  generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'workspace';
  }

  generateUniqueName(name: string, excludeProjectId?: string): string {
    const trimmed = (name || 'Untitled Project').trim();
    const existingNames = new Set(
      this.projects()
        .filter(p => p.id !== excludeProjectId)
        .map(p => (p.name || '').trim().toLowerCase())
    );

    if (!existingNames.has(trimmed.toLowerCase())) {
      return trimmed;
    }

    let counter = 2;
    let candidate = `${trimmed} (${counter})`;
    while (existingNames.has(candidate.toLowerCase())) {
      counter++;
      candidate = `${trimmed} (${counter})`;
    }
    return candidate;
  }

  generateUniqueSlug(nameOrSlug: string, excludeProjectId?: string): string {
    const baseSlug = this.generateSlug(nameOrSlug);
    const existingSlugs = new Set(
      this.projects()
        .filter(p => p.id !== excludeProjectId)
        .map(p => (p.slug || '').trim().toLowerCase())
    );

    if (!existingSlugs.has(baseSlug.toLowerCase())) {
      return baseSlug;
    }

    let counter = 2;
    let candidate = `${baseSlug}-${counter}`;
    while (existingSlugs.has(candidate.toLowerCase())) {
      counter++;
      candidate = `${baseSlug}-${counter}`;
    }
    return candidate;
  }

  private saveTimeoutTimer: any = null;

  saveToStorage(delayMs: number = 100) {
    if (delayMs <= 0) {
      this.saveToStorageImmediate();
      return;
    }

    if (this.saveTimeoutTimer) {
      clearTimeout(this.saveTimeoutTimer);
      this.saveTimeoutTimer = null;
    }

    this.saveTimeoutTimer = setTimeout(() => {
      this.saveToStorageImmediate();
    }, delayMs);
  }

  saveToStorageImmediate() {
    if (typeof localStorage === 'undefined') return;
    if (this.saveTimeoutTimer) {
      clearTimeout(this.saveTimeoutTimer);
      this.saveTimeoutTimer = null;
    }

    const currentUser = this.authService.user();
    if (!currentUser?.id) return;
    localStorage.setItem(`bilo_projects_data_${currentUser.id}`, JSON.stringify({
      projects: this.projects(),
      activities: this.activities()
    }));
    if (this.activeProject()) {
      localStorage.setItem('bilo_active_project_id', this.activeProject()!.id);
    }
  }

  async loadFromSupabase() {
    if (!this.supabaseService.isOnline() || !this.supabaseService.isConfigured) return;

    const currentUser = this.authService.user();
    if (!currentUser) {
      this.projects.set([]);
      this.activities.set([]);
      this.activeProject.set(null);
      return;
    }

    this.loading.set(true);
    try {
      const { data, error } = await this.supabaseService.supabase
        .from('projects')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        const projects = data as Project[];
        this.projects.set(projects);
        const savedActiveId = localStorage.getItem('bilo_active_project_id');
        const found = savedActiveId ? projects.find(p => p.id === savedActiveId) : null;
        this.activeProject.set((found as Project) || (projects[0] as Project));
      } else if (!error && (!data || data.length === 0)) {
        // Auto-create initial project in Supabase if new user
        const defaultName = this.getDefaultWorkspaceName();
        await this.createProject({
          name: defaultName,
          slug: this.generateSlug(defaultName),
          description: 'Primary workspace for task management and kanban board',
          color: '#06b6d4',
          icon: 'fi fi-rr-folder'
        });
      }

      // Load current user's explicit project membership roles
      try {
        const { data: myRoles } = await this.supabaseService.supabase
          .from('project_members')
          .select('project_id, role')
          .eq('user_id', currentUser.id);
        if (Array.isArray(myRoles)) {
          const roleMap: Record<string, ProjectRole> = {};
          for (const row of myRoles as any[]) {
            if (row?.project_id && row?.role) {
              roleMap[row.project_id] = row.role as ProjectRole;
            }
          }
          this.memberRolesByProject.set(roleMap);
        }
      } catch {}

      // Load activities from Supabase project_activities
      const { data: actData, error: actError } = await this.supabaseService.supabase
        .from('project_activities')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('timestamp', { ascending: false })
        .limit(100);

      if (!actError && actData) {
        const sanitized = (actData as ProjectActivity[]).map(a => ({
          ...a,
          action: this.sanitizeActivityText(a.action),
          description: this.sanitizeActivityText(a.description)
        }));
        this.activities.set(sanitized);
      } else {
        this.activities.set([]);
      }

    } catch (e) {
      console.warn('Could not load data from Supabase', e);
    } finally {
      this.loading.set(false);
    }
  }

  setActiveProject(projectIdOrProject: string | Project | null | undefined): boolean {
    if (!projectIdOrProject) {
      const current = this.activeProject();
      if (current && this.projects().some(p => p.id === current.id)) {
        return false;
      }
      const fallback = this.projects()[0] || null;
      this.activeProject.set(fallback);
      this.saveToStorage();
      return fallback !== null;
    }

    if (typeof projectIdOrProject === 'object') {
      const projId = projectIdOrProject.id;
      const found = this.projects().find(p => p.id === projId) || projectIdOrProject;
      if (found && !this.projects().some(p => p.id === found.id)) {
        this.projects.update(list => [found, ...list]);
      }
      this.activeProject.set(found);
      this.saveToStorage();
      return true;
    }

    if (typeof projectIdOrProject === 'string') {
      const found = this.projects().find(p => p.id === projectIdOrProject || p.slug === projectIdOrProject);
      if (found) {
        this.activeProject.set(found);
        this.saveToStorage();
        return true;
      }
    }

    // Invalid or unknown project ID provided
    const current = this.activeProject();
    if (current && this.projects().some(p => p.id === current.id)) {
      console.warn(`[ProjectService] setActiveProject called with non-matching ID "${projectIdOrProject}". Retaining active project "${current.name}".`);
      return false;
    }

    const fallback = this.projects()[0] || null;
    console.warn(`[ProjectService] setActiveProject called with non-matching ID "${projectIdOrProject}". Falling back to project "${fallback?.name || 'none'}".`);
    this.activeProject.set(fallback);
    this.saveToStorage();
    return fallback !== null;
  }

  // --- Role-Based Permissions ---

  setUserRoleForProject(projectId: string, role: ProjectRole) {
    if (!projectId) return;
    this.memberRolesByProject.update(map => ({ ...map, [projectId]: role }));
  }

  getUserRole(projectId?: string | null): ProjectRole | null {
    const targetId = projectId || this.activeProject()?.id;
    if (!targetId) return null;

    const currentUser = this.authService.user();
    const proj = this.projects().find(p => p.id === targetId);
    const explicitRole = this.memberRolesByProject()[targetId];

    if (proj && currentUser?.id && proj.user_id && proj.user_id === currentUser.id) {
      return 'owner';
    }
    if (explicitRole) {
      return explicitRole;
    }
    if (proj) {
      if (!proj.user_id || (currentUser?.id && proj.user_id === currentUser.id)) {
        return 'owner';
      }
      return currentUser ? 'viewer' : null;
    }
    return null;
  }

  can(permission: ProjectPermission, projectId?: string | null): boolean {
    const role = this.getUserRole(projectId);
    if (!role) return false;
    return hasPermission(role, permission);
  }

  checkPermission(permission: ProjectPermission, projectId?: string | null): { allowed: boolean; reason?: string } {
    const role = this.getUserRole(projectId);
    return assertPermission(role, permission);
  }

  // --- CRUD Operations ---

  async createProjectFromTemplate(
    projectData: Partial<Project>,
    templateId: ProjectTemplateId = 'blank',
    includeStarterTasks: boolean = true
  ): Promise<Project> {
    const template = getProjectTemplateById(templateId);
    const mergedLabels = sanitizeLabels([
      ...(template.defaultLabels || []),
      ...(projectData.labels || [])
    ]);
    const customFields = (template.customFields || []).map(f => ({
      ...f,
      id: crypto.randomUUID()
    }));

    const created = await this.createProject({
      ...projectData,
      color: projectData.color || template.color,
      icon: projectData.icon || template.icon,
      labels: mergedLabels,
      custom_fields: customFields.length > 0 ? customFields : projectData.custom_fields
    });

    // Apply template workflows to WorkflowService & Supabase
    try {
      const workflowService = this.injector.get(WorkflowService, null);
      if (workflowService) {
        const templateWorkflows = buildWorkflowsFromTemplate(created.id, template);
        workflowService.workflowsByProject.update(map => ({
          ...map,
          [created.id]: templateWorkflows
        }));
        workflowService.saveToStorage();

        if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
          try {
            await this.supabaseService.supabase
              .from('workflows')
              .insert(templateWorkflows.map(w => ({
                id: w.id,
                project_id: created.id,
                name: w.name,
                color: w.color,
                position: w.position
              })));
          } catch {}
        }
      }
    } catch (e) {
      console.warn('[ProjectService] Could not initialize template workflows:', e);
    }

    // Optionally seed starter tasks
    if (includeStarterTasks && template.starterTasks && template.starterTasks.length > 0) {
      try {
        const taskService = this.injector.get(TaskService, null);
        if (taskService) {
          for (const st of template.starterTasks) {
            await taskService.createTask({
              project_id: created.id,
              title: st.title,
              description: st.description,
              type: st.type,
              priority: st.priority,
              status: st.status,
              labels: st.labels || []
            });
          }
        }
      } catch (e) {
        console.warn('[ProjectService] Could not seed starter tasks:', e);
      }
    }

    this.logActivity(created.id, 'Template Applied', `Initialized from "${template.name}" template`);
    return created;
  }

  async createProject(projectData: Partial<Project>): Promise<Project> {
    const currentUser = this.authService.user();
    const generatedId = crypto.randomUUID();

    const rawName = (projectData.name || 'Untitled Project').trim();
    const uniqueName = this.generateUniqueName(rawName);
    const uniqueSlug = projectData.slug
      ? this.generateUniqueSlug(projectData.slug)
      : this.generateUniqueSlug(uniqueName);

    const newProj: Project = {
      id: generatedId,
      user_id: currentUser?.id,
      name: uniqueName,
      slug: uniqueSlug,
      description: projectData.description || '',
      repository_url: projectData.repository_url || '',
      status: projectData.status || 'active',
      labels: sanitizeLabels(projectData.labels),
      color: projectData.color || '#06b6d4',
      image_url: projectData.image_url || '',
      icon: projectData.icon || '',
      custom_fields: projectData.custom_fields,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    // Update state immediately
    this.projects.update(list => [newProj, ...list]);
    this.activeProject.set(newProj);
    this.logActivity(newProj.id, 'Created', `Project "${newProj.name}" created`);
    this.saveToStorage();

    const payload: any = {
      id: newProj.id,
      name: newProj.name,
      slug: newProj.slug,
      description: newProj.description,
      repository_url: newProj.repository_url,
      status: newProj.status,
      labels: newProj.labels,
      color: newProj.color,
      image_url: newProj.image_url,
      icon: newProj.icon
    };
    if (currentUser?.id) {
      payload.user_id = currentUser.id;
    }

    if (currentUser?.id && this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        let { error: projErr } = await this.supabaseService.supabase
          .from('projects')
          .upsert([payload]);

        if (projErr && projErr.code === 'PGRST204') {
          const fallbackPayload = { ...payload };
          delete fallbackPayload.image_url;
          delete fallbackPayload.icon;
          const retry = await this.supabaseService.supabase
            .from('projects')
            .upsert([fallbackPayload]);
          projErr = retry.error;
        }

        if (projErr) {
          console.error('[ProjectService] Failed to save project to Supabase:', projErr.message || projErr);
        } else {
          // Project row created in Supabase! Now insert owner record in project_members
          const { error: memberErr } = await this.supabaseService.supabase
            .from('project_members')
            .upsert([{
              project_id: newProj.id,
              user_id: currentUser.id,
              role: 'owner',
              user_email: currentUser.email || undefined,
              user_name: this.authService.userName() || undefined
            }]);
          if (memberErr) {
            console.warn('Failed to add owner to project_members:', memberErr);
          }
        }
      } catch (e) {
        console.error('[ProjectService] Error saving project to Supabase:', e);
      }
    }

    return newProj;
  }

  async uploadProjectImage(file: File): Promise<string> {
    const allowedMimeTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
    if (!file || !allowedMimeTypes.includes((file.type || '').toLowerCase())) {
      console.warn('[ProjectService] Invalid or untrusted image file type:', file?.type);
      return '';
    }

    const MAX_PROJECT_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB limit for project logos
    if (file.size > MAX_PROJECT_IMAGE_SIZE_BYTES) {
      console.warn(`[ProjectService] Image size (${(file.size / 1024 / 1024).toFixed(1)}MB) exceeds 5MB limit`);
      return '';
    }

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const fileExt = file.name.split('.').pop() || 'png';
        const fileName = `project-${crypto.randomUUID()}.${fileExt}`;

        const timeoutPromise = new Promise<{ data: null; error: any }>((resolve) => {
          setTimeout(() => resolve({ data: null, error: new Error('Upload request timed out after 15s') }), 15000);
        });

        const uploadPromise = this.supabaseService.supabase.storage
          .from('project-images')
          .upload(fileName, file, {
            cacheControl: '3600',
            upsert: true
          });

        const result = await Promise.race([uploadPromise, timeoutPromise]);

        if (result && !result.error && result.data) {
          const { data: publicUrlData } = this.supabaseService.supabase.storage
            .from('project-images')
            .getPublicUrl(fileName);

          if (publicUrlData?.publicUrl) {
            return publicUrlData.publicUrl;
          }
        } else if (result?.error) {
          console.warn('[Supabase Storage] Upload failed or timed out:', result.error?.message);
        }
      } catch (e) {
        console.warn('[Supabase Storage] Exception during upload:', e);
      }
    }

    // Lightweight Compressed Fallback: Downscale project avatar to 300x300, 0.70 quality (~15-30KB)
    try {
      const compressed = await compressImageFile(file, 300, 300, 0.70);
      if (compressed && compressed.length > 150000) {
        return await compressImageFile(file, 150, 150, 0.50);
      }
      return compressed;
    } catch (e) {
      console.warn('Failed to compress project image fallback:', e);
      return '';
    }
  }

  async updateProject(id: string, updates: Partial<Project>): Promise<Project | null> {
    const currentProj = this.projects().find(p => p.id === id);
    if (!currentProj) return null;

    let finalName = updates.name ? updates.name.trim() : undefined;
    let finalSlug = updates.slug ? updates.slug.trim() : undefined;

    if (finalSlug) {
      finalSlug = this.generateUniqueSlug(finalSlug, id);
      if (finalName && currentProj.name.trim().toLowerCase() !== finalName.toLowerCase()) {
        finalName = this.generateUniqueName(finalName, id);
      }
    } else if (finalName && currentProj.name.trim().toLowerCase() !== finalName.toLowerCase()) {
      finalName = this.generateUniqueName(finalName, id);
      finalSlug = this.generateUniqueSlug(finalName, id);
    }

    const updatedProj: Project = {
      ...currentProj,
      ...updates,
      ...(updates.labels !== undefined ? { labels: sanitizeLabels(updates.labels) } : {}),
      ...(finalName ? { name: finalName } : {}),
      ...(finalSlug ? { slug: finalSlug } : {}),
      updated_at: new Date().toISOString()
    };

    this.projects.update(list => list.map(p => (p.id === id ? updatedProj : p)));

    if (this.activeProject()?.id === id) {
      this.activeProject.set(updatedProj);
    }
    this.logActivity(id, 'Updated', `Project metadata updated`);
    this.saveToStorage();

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      const updatePayload: any = {
        name: updatedProj.name,
        slug: updatedProj.slug,
        description: updatedProj.description,
        repository_url: updatedProj.repository_url,
        status: updatedProj.status,
        labels: updatedProj.labels,
        color: updatedProj.color,
        image_url: updatedProj.image_url,
        icon: updatedProj.icon,
        custom_fields: updatedProj.custom_fields || [],
        updated_at: updatedProj.updated_at
      };
      try {
        let { error } = await this.supabaseService.supabase
          .from('projects')
          .update(updatePayload)
          .eq('id', id);

        if (error && error.code === 'PGRST204') {
          delete updatePayload.image_url;
          delete updatePayload.icon;
          delete updatePayload.custom_fields;
          const retry = await this.supabaseService.supabase
            .from('projects')
            .update(updatePayload)
            .eq('id', id);
          error = retry.error;
        }
        if (error) {
          console.error('[ProjectService] Failed to update project in Supabase:', error.message || error);
        }
      } catch (e) {
        console.error('[ProjectService] Exception updating project in Supabase:', e);
      }
    }

    return updatedProj;
  }

  async archiveProject(id: string) {
    const proj = this.projects().find(p => p.id === id);
    if (!proj) return;
    const newStatus = proj.status === 'archived' ? 'active' : 'archived';
    await this.updateProject(id, { status: newStatus });
  }

  async addCustomField(projectId: string, field: Omit<CustomFieldDefinition, 'id'>): Promise<CustomFieldDefinition | null> {
    const proj = this.projects().find(p => p.id === projectId);
    if (!proj) return null;
    const cleanName = (field.name || '').trim();
    if (!cleanName) return null;

    const newField: CustomFieldDefinition = {
      id: crypto.randomUUID(),
      name: cleanName,
      type: field.type,
      options: field.options && field.options.length > 0 ? field.options : undefined,
      required: !!field.required
    };
    const nextFields = [...(proj.custom_fields || []), newField];
    await this.updateProject(projectId, { custom_fields: nextFields });
    return newField;
  }

  async removeCustomField(projectId: string, fieldId: string): Promise<boolean> {
    const proj = this.projects().find(p => p.id === projectId);
    if (!proj) return false;
    const nextFields = (proj.custom_fields || []).filter(f => f.id !== fieldId);
    await this.updateProject(projectId, { custom_fields: nextFields });
    return true;
  }

  async deleteProject(id: string) {
    const proj = this.projects().find(p => p.id === id);
    if (!proj) return;

    const perm = this.checkPermission('delete_project', id);
    if (!perm.allowed) {
      console.warn('[ProjectService] deleteProject blocked:', perm.reason);
      return;
    }

    // 1) Cascade delete tasks, comments, and history from TaskService memory & storage
    try {
      const taskService = this.injector.get(TaskService);
      taskService.deleteTasksForProject(id);
    } catch (e) {
      console.warn('Could not cascade delete tasks for project:', e);
    }

    // 2) Cascade delete custom workflows from WorkflowService memory & storage
    try {
      const workflowService = this.injector.get(WorkflowService);
      workflowService.deleteWorkflowsForProject(id);
    } catch (e) {
      console.warn('Could not cascade delete workflows for project:', e);
    }

    // 2b) Cascade delete planning goals & milestones from PlanningService
    try {
      const planningService = this.injector.get(PlanningService);
      planningService?.deletePlanningForProject?.(id);
    } catch (e) {
      console.warn('Could not cascade delete planning data for project:', e);
    }

    // 3) Filter out project and its activities from ProjectService state
    this.projects.update(list => list.filter(p => p.id !== id));
    this.tasks.update(list => list.filter(t => t.project_id !== id));
    this.activities.update(list => list.filter(a => a.project_id !== id));

    if (this.activeProject()?.id === id) {
      const remaining = this.projects();
      this.activeProject.set(remaining.length > 0 ? remaining[0] : null);
    }

    this.saveToStorage();

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const sb = this.supabaseService.supabase;
        try {
          const { data: projTasks } = await sb.from('tasks').select('id').eq('project_id', id);
          if (projTasks && projTasks.length > 0) {
            const taskIds = projTasks.map((t: any) => t.id);
            await sb.from('task_comments').delete().in('task_id', taskIds);
            await sb.from('task_status_history').delete().in('task_id', taskIds);
          }
          await sb.from('tasks').delete().eq('project_id', id);
          await sb.from('workflows').delete().eq('project_id', id);
          await sb.from('project_activities').delete().eq('project_id', id);
          await sb.from('project_members').delete().eq('project_id', id);
        } catch (cascadeErr) {
          console.warn('[ProjectService] Non-fatal error during pre-delete cascade cleanup:', cascadeErr);
        }

        const { error } = await sb.from('projects').delete().eq('id', id);
        if (error) {
          console.error('[ProjectService] Failed to delete project in Supabase:', error.message || error);
        }
      } catch (e) {
        console.error('[ProjectService] Exception deleting project in Supabase:', e);
      }
    }
  }

  sanitizeActivityText(input?: string): string {
    if (!input) return '';
    return input
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
      .replace(/<[^>]*>/g, '')
      .replace(/javascript:/gi, '')
      .replace(/on\w+\s*=/gi, '')
      .trim();
  }

  logActivity(projectId: string, action: string, description: string) {
    const currentUser = this.authService.user();
    const cleanAction = this.sanitizeActivityText(action);
    const cleanDescription = this.sanitizeActivityText(description);

    const newAct: ProjectActivity = {
      id: crypto.randomUUID(),
      project_id: projectId || 'global',
      user_id: currentUser?.id,
      action: cleanAction,
      description: cleanDescription,
      timestamp: new Date().toISOString()
    };
    this.activities.update(list => [newAct, ...list]);
    this.saveToStorage();

    if (currentUser?.id && this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      Promise.resolve(
        this.supabaseService.supabase
          .from('project_activities')
          .upsert([{ ...newAct, user_id: currentUser.id }])
      ).catch(e => {
        console.warn('[ProjectService] Failed to save project activity:', e);
      });
    }
  }

  resetState() {
    const currentUser = this.authService.user();
    if (currentUser?.id) {
      localStorage.removeItem(`bilo_projects_data_${currentUser.id}`);
    }
    localStorage.removeItem('bilo_projects_data');
    this.projects.set([]);
    this.activities.set([]);
    this.tasks.set([]);
    this.activeProject.set(null);
  }

  getProjectProgress(projectId: string): { completed: number; total: number; percent: number } {
    let allTasks: Task[] = [];
    try {
      const taskService = this.injector.get(TaskService);
      allTasks = taskService.tasks() || [];
    } catch (e) {
      allTasks = this.tasks() || [];
    }
    const projTasks = (allTasks || []).filter(t => t && t.project_id === projectId);
    const total = projTasks.length;
    if (!total || total <= 0) return { completed: 0, total: 0, percent: 0 };
    const completed = projTasks.filter(t => t && (t.completed || (t.status || '').toLowerCase() === 'done' || (t.status || '').toLowerCase() === 'completed')).length;
    const rawPercent = Math.round((completed / total) * 100);
    const percent = Number.isFinite(rawPercent) ? Math.min(100, Math.max(0, rawPercent)) : 0;
    return { completed, total, percent };
  }

  getProjectRecentActivity(projectId: string): ProjectActivity[] {
    return this.activities()
      .filter(a => a.project_id === projectId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 5);
  }

  // --- Project Members & Ownership ---

  async getProjectMembers(projectId: string): Promise<ProjectMember[]> {
    let rawMembers: ProjectMember[] = [];
    if (this.supabaseService.isOnline()) {
      try {
        const { data, error } = await this.supabaseService.supabase
          .from('project_members')
          .select('*')
          .eq('project_id', projectId);

        if (error) {
          console.error('Failed to fetch project members from Supabase:', error.message || error);
        } else if (data) {
          rawMembers = data as ProjectMember[];
        }
      } catch (e) {
        console.error('Exception while fetching project members:', e);
      }
    } else {
      console.warn('[ProjectService] Network unavailable; cannot fetch remote project members.');
    }

    // If database query produced no members (due to offline state, error, or empty database response), build fallback members from local memory
    if (rawMembers.length === 0) {
      const fallbackMap = new Map<string, ProjectMember>();

      // 1. Add current user as member/owner
      const currentUser = this.authService.user();
      if (currentUser) {
        const meta = currentUser.user_metadata;
        const name = meta?.['display_name'] || meta?.['full_name'] || meta?.['name'] ||
          (currentUser.email ? currentUser.email.split('@')[0].split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ') : 'User');
        const userKey = (currentUser.id || currentUser.email || 'user').toLowerCase();
        fallbackMap.set(userKey, {
          id: `local_m_${currentUser.id || 'user'}`,
          project_id: projectId,
          user_id: currentUser.id || currentUser.email || 'user',
          role: 'owner',
          user_email: currentUser.email,
          user_name: name,
          created_at: new Date().toISOString()
        });
      }

      // 2. Add project creator/owner if known
      const proj = this.projects().find(p => p.id === projectId);
      if (proj?.user_id && !fallbackMap.has(proj.user_id.toLowerCase())) {
        fallbackMap.set(proj.user_id.toLowerCase(), {
          id: `local_m_${proj.user_id}`,
          project_id: projectId,
          user_id: proj.user_id,
          role: 'owner',
          user_name: proj.user_id.includes('@') ? proj.user_id.split('@')[0] : `Owner (${proj.user_id.slice(0, 6)})`,
          created_at: new Date().toISOString()
        });
      }

      // 3. Add assignees from local tasks for this project
      const projTasks = this.tasks().filter(t => t.project_id === projectId);
      for (const t of projTasks) {
        if (t.assignee && t.assignee !== 'Unassigned' && t.assignee !== 'Self') {
          const key = t.assignee.toLowerCase();
          if (!fallbackMap.has(key)) {
            fallbackMap.set(key, {
              id: `local_m_task_${t.id}`,
              project_id: projectId,
              user_id: t.assignee,
              role: 'member',
              user_name: t.assignee,
              created_at: new Date().toISOString()
            });
          }
        }
      }

      rawMembers = Array.from(fallbackMap.values());
    }

    const currentUser = this.authService.user();
    const uniqueMembersMap = new Map<string, ProjectMember>();

    rawMembers.forEach(m => {
      const key = (m.user_id || m.user_email || m.id).toLowerCase();
      if (!uniqueMembersMap.has(key)) {
        uniqueMembersMap.set(key, m);
      } else {
        const existing = uniqueMembersMap.get(key)!;
        if (m.role === 'owner' || (m.role === 'admin' && existing.role !== 'owner')) {
          uniqueMembersMap.set(key, m);
        }
      }
    });

    const members = Array.from(uniqueMembersMap.values());
    if (currentUser) {
      const me = members.find(
        m => m.user_id === currentUser.id || (currentUser.email && m.user_email?.toLowerCase() === currentUser.email.toLowerCase())
      );
      if (me?.role) {
        this.setUserRoleForProject(projectId, me.role);
      }
    }
    return members.map(m => {
      if (currentUser && (m.user_id === currentUser.id || m.user_email === currentUser.email)) {
        const meta = currentUser.user_metadata;
        const name = meta?.['display_name'] || meta?.['full_name'] || meta?.['name'] ||
          (currentUser.email ? currentUser.email.split('@')[0].split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ') : '');
        return {
          ...m,
          user_name: m.user_name || name,
          user_email: m.user_email || currentUser.email
        };
      }
      return m;
    });
  }

  async addProjectMemberDetailed(
    projectId: string,
    userIdOrEmail: string,
    role: ProjectRole = 'member',
    userName?: string,
    userEmail?: string
  ): Promise<{ success: boolean; message?: string; error?: string; code?: string }> {
    const trimmedInput = (userIdOrEmail || '').trim();
    if (!trimmedInput) {
      return { success: false, error: 'Please enter a valid User ID or email address.' };
    }

    const isEmailInput = trimmedInput.includes('@');
    if (isEmailInput) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(trimmedInput)) {
        return { success: false, error: `"${trimmedInput}" is not a valid email address format.` };
      }
    }

    if (!this.supabaseService.isOnline()) {
      return { success: false, error: 'Cannot add member without network connection. Please reconnect.' };
    }

    const activeUser = this.authService.user();
    const isSelfJoin = !!activeUser && (
      trimmedInput === activeUser.id ||
      (!!activeUser.email && trimmedInput.toLowerCase() === activeUser.email.toLowerCase())
    );
    const callerRole = this.getUserRole(projectId);
    if (!isSelfJoin && callerRole && !hasPermission(callerRole, 'manage_members')) {
      return {
        success: false,
        code: 'PERMISSION_DENIED',
        error: `Permission denied: ${callerRole.toUpperCase()} role cannot manage project members.`
      };
    }
    if (role === 'owner' && callerRole && !hasPermission(callerRole, 'transfer_ownership')) {
      return {
        success: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: only the project owner can assign the owner role.'
      };
    }

    try {
      let finalUserId = trimmedInput;
      let finalEmail = userEmail || (isEmailInput ? trimmedInput.toLowerCase() : undefined);
      let finalName = userName;

      const currentUser = this.authService.user();
      if (currentUser && (trimmedInput === currentUser.id || (currentUser.email && trimmedInput.toLowerCase() === currentUser.email.toLowerCase()))) {
        finalUserId = currentUser.id;
        finalEmail = currentUser.email || finalEmail;
        const meta = currentUser.user_metadata;
        finalName = finalName || meta?.['display_name'] || meta?.['full_name'] || meta?.['name'] || undefined;
      }

      // Check if user is already a member of this project
      const existingMembers = await this.getProjectMembers(projectId);
      const existing = existingMembers.find(
        m => m.user_id?.toLowerCase() === trimmedInput.toLowerCase() ||
             (m.user_email && finalEmail && m.user_email.toLowerCase() === finalEmail.toLowerCase())
      );

      if (existing) {
        if (existing.role !== role && existing.role !== 'owner') {
          await this.updateMemberRole(projectId, existing.id, role);
          return {
            success: true,
            message: `Updated ${existing.user_name || existing.user_email || 'member'}'s role to ${role.toUpperCase()}.`
          };
        }
        return {
          success: true,
          message: `User "${existing.user_name || existing.user_email || trimmedInput}" is already a member of this project.`
        };
      }

      // User Profile Lookup for Email or ID in Supabase
      if (this.supabaseService.isConfigured) {
        try {
          let profileQuery = this.supabaseService.supabase
            .from('user_profiles')
            .select('id, email, display_name');

          if (isEmailInput) {
            profileQuery = profileQuery.eq('email', trimmedInput.toLowerCase());
          } else {
            profileQuery = profileQuery.eq('id', trimmedInput);
          }

          const rawProfileRes: any = typeof profileQuery.maybeSingle === 'function' ? await profileQuery.maybeSingle() : await profileQuery;
          const profile: any = Array.isArray(rawProfileRes?.data) ? rawProfileRes.data[0] : rawProfileRes?.data;

          if (profile) {
            finalUserId = profile.id || finalUserId;
            finalEmail = profile.email || finalEmail;
            finalName = profile.display_name || finalName;
          } else if (isEmailInput) {
            // Check if email exists in project_members
            const memberQuery = this.supabaseService.supabase
              .from('project_members')
              .select('user_id, user_email, user_name')
              .eq('user_email', trimmedInput.toLowerCase());
            const rawMemberRes: any = typeof memberQuery.maybeSingle === 'function' ? await memberQuery.maybeSingle() : await memberQuery;
            const memberData: any = Array.isArray(rawMemberRes?.data) ? rawMemberRes.data[0] : rawMemberRes?.data;

            if (memberData) {
              finalUserId = memberData.user_id || finalUserId;
              finalEmail = memberData.user_email || finalEmail;
              finalName = memberData.user_name || finalName;
            } else if (!currentUser || (currentUser.email && currentUser.email.toLowerCase() !== trimmedInput.toLowerCase())) {
              return {
                success: false,
                error: `No registered account found for "${trimmedInput}". Share an invite link with them so they can register and join.`,
                code: 'USER_NOT_FOUND'
              };
            }
          }
        } catch (profileErr) {
          console.warn('[ProjectService] User profile lookup notice:', profileErr);
        }
      }

      if (!finalName && finalEmail) {
        const parts = finalEmail.split('@')[0];
        finalName = parts.split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
      } else if (!finalName && !finalUserId.includes('-')) {
        const clean = finalUserId.replace(/^usr_/, '').replace(/^user_/, '');
        finalName = clean.split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
      }

      const payload: any = {
        project_id: projectId,
        user_id: finalUserId,
        role
      };
      if (finalEmail) payload.user_email = finalEmail;
      if (finalName) payload.user_name = finalName;

      const { error } = await this.supabaseService.supabase
        .from('project_members')
        .upsert([payload]);

      if (error) {
        if (error.code === '23503' || String(error.message).includes('foreign key constraint')) {
          return {
            success: false,
            error: `User "${trimmedInput}" is not registered in the system database.`,
            code: 'USER_NOT_FOUND'
          };
        }
        if (error.code === '42501' || String(error.message).includes('row-level security')) {
          return {
            success: false,
            error: 'Permission denied. Only project owners and admins can add team members.',
            code: 'PERMISSION_DENIED'
          };
        }
        return {
          success: false,
          error: `Failed to add member: ${error.message}`
        };
      }

      // Clear from removed list if user was re-added explicitly
      try {
        const removedKey = `bilo_removed_members_${projectId}`;
        const currentRemovedStr = localStorage.getItem(removedKey) || '[]';
        let removedList: string[] = JSON.parse(currentRemovedStr);
        removedList = removedList.filter(
          id => id.toLowerCase() !== finalUserId.toLowerCase() &&
                (!finalEmail || id.toLowerCase() !== finalEmail.toLowerCase())
        );
        localStorage.setItem(removedKey, JSON.stringify(removedList));
      } catch (e) {}

      this.logActivity(projectId, 'Member Added', `${finalName || finalUserId} added as ${role}`);
      try {
        const projName = this.projects().find(p => p.id === projectId)?.name || 'Workspace';
        this.injector?.get(PushNotificationService)?.notifyAddedToProject?.(projName, role);
      } catch {}
      return {
        success: true,
        message: `Added ${finalName || finalEmail || finalUserId} as ${role.toUpperCase()} successfully.`
      };

    } catch (e: any) {
      console.warn('Failed to add project member:', e);
      return {
        success: false,
        error: `Unexpected error adding member: ${e?.message || 'Operation failed'}`
      };
    }
  }

  async addProjectMember(
    projectId: string,
    userId: string,
    role: ProjectRole = 'member',
    userName?: string,
    userEmail?: string
  ): Promise<boolean> {
    const res = await this.addProjectMemberDetailed(projectId, userId, role, userName, userEmail);
    return res.success;
  }

  async removeProjectMember(projectId: string, memberId: string): Promise<boolean> {
    if (!this.supabaseService.isOnline()) return false;
    const role = this.getUserRole(projectId);
    if (role && !hasPermission(role, 'manage_members')) {
      console.warn('[ProjectService] removeProjectMember blocked: insufficient role', role);
      return false;
    }
    try {
      const members = await this.getProjectMembers(projectId);
      const target = members.find(m => m.id === memberId);
      if (target?.role === 'owner') {
        console.warn('[ProjectService] Cannot remove project owner.');
        return false;
      }

      const { error } = await this.supabaseService.supabase
        .from('project_members')
        .delete()
        .eq('id', memberId);

      if (!error) {
        if (target) {
          try {
            const removedKey = `bilo_removed_members_${projectId}`;
            const currentRemovedStr = localStorage.getItem(removedKey) || '[]';
            let removedList: string[] = JSON.parse(currentRemovedStr);

            if (target.user_id && !removedList.includes(target.user_id)) {
              removedList.push(target.user_id);
            }
            if (target.user_email && !removedList.includes(target.user_email.toLowerCase())) {
              removedList.push(target.user_email.toLowerCase());
            }
            localStorage.setItem(removedKey, JSON.stringify(removedList));
          } catch (e) {}
        }

        this.logActivity(projectId, 'Member Removed', `Project member removed`);
        return true;
      }
    } catch (e) {
      console.warn('Failed to remove project member:', e);
    }
    return false;
  }

  async updateMemberRole(projectId: string, memberId: string, newRole: ProjectRole): Promise<boolean> {
    if (!this.supabaseService.isOnline()) return false;
    const callerRole = this.getUserRole(projectId);
    if (callerRole && !hasPermission(callerRole, 'manage_members')) {
      console.warn('[ProjectService] updateMemberRole blocked: insufficient role', callerRole);
      return false;
    }
    if (newRole === 'owner' && callerRole && !hasPermission(callerRole, 'transfer_ownership')) {
      console.warn('[ProjectService] Only the project owner can assign the owner role.');
      return false;
    }
    try {
      const { error } = await this.supabaseService.supabase
        .from('project_members')
        .update({ role: newRole })
        .eq('id', memberId);

      if (!error) {
        this.logActivity(projectId, 'Role Updated', `Member role updated to ${newRole}`);
        return true;
      }
    } catch (e) {
      console.warn('Failed to update member role:', e);
    }
    return false;
  }

  async transferOwnership(projectId: string, targetUserId: string): Promise<boolean> {
    if (!this.supabaseService.isOnline()) return false;
    const callerRole = this.getUserRole(projectId);
    if (callerRole && !hasPermission(callerRole, 'transfer_ownership')) {
      console.warn('[ProjectService] transferOwnership blocked: only owner can transfer ownership.');
      return false;
    }
    try {
      // Prefer atomic server-side SECURITY DEFINER RPC when available
      let transferred = false;
      if (typeof (this.supabaseService.supabase as any)?.rpc === 'function') {
        const { error: rpcErr } = await (this.supabaseService.supabase as any).rpc('transfer_project_ownership', {
          p_project_id: projectId,
          p_new_owner_id: targetUserId
        });
        if (!rpcErr) {
          transferred = true;
        } else if (rpcErr.code === 'P0001' || (rpcErr.message || '').toLowerCase().includes('permission denied')) {
          console.warn('[ProjectService] Server denied ownership transfer:', rpcErr.message);
          return false;
        }
      }

      if (!transferred) {
        const { error: projError } = await this.supabaseService.supabase
          .from('projects')
          .update({ user_id: targetUserId, updated_at: new Date().toISOString() })
          .eq('id', projectId);

        if (projError) return false;
        await this.addProjectMember(projectId, targetUserId, 'owner');
      }

      this.projects.update(list => list.map(p => p.id === projectId ? { ...p, user_id: targetUserId } : p));
      const currentUser = this.authService.user();
      if (currentUser && currentUser.id !== targetUserId) {
        this.setUserRoleForProject(projectId, 'admin');
      }
      this.logActivity(projectId, 'Ownership Transferred', `Project ownership transferred to ${targetUserId}`);
      return true;
    } catch (e) {
      console.warn('Failed to transfer ownership:', e);
    }
    return false;
  }

  // --- Invite Link & Workspace Joining ---

  async generateInviteLink(
    projectId: string,
    role: ProjectRole = 'member',
    expiresInMs: number = 7 * 24 * 60 * 60 * 1000
  ): Promise<string> {
    const origin = typeof window !== 'undefined' ? (window.location.origin + window.location.pathname) : '';
    const token = await createSecureInviteToken(projectId, role, expiresInMs);
    return `${origin}?token=${encodeURIComponent(token)}`;
  }

  revokeInviteLinks(projectId: string): boolean {
    try {
      localStorage.setItem(`bilo_project_invite_revoked_${projectId}`, Date.now().toString());
      this.logActivity(projectId, 'Invite Links Revoked', 'All previous invite links were invalidated');
      return true;
    } catch (e) {
      console.warn('Failed to revoke invite links:', e);
      return false;
    }
  }

  isInviteLinkRevoked(projectId: string, tokenIssuedAt?: number): boolean {
    try {
      const revokedAtStr = localStorage.getItem(`bilo_project_invite_revoked_${projectId}`);
      if (!revokedAtStr) return false;
      const revokedAt = parseInt(revokedAtStr, 10);
      if (isNaN(revokedAt)) return false;
      if (!tokenIssuedAt || tokenIssuedAt <= revokedAt) {
        return true;
      }
    } catch (e) {}
    return false;
  }

  async fetchProjectById(projectId: string): Promise<Project | null> {
    const existing = this.projects().find(p => p.id === projectId);
    if (existing) return existing;

    if (!this.supabaseService.isOnline()) return null;
    try {
      const { data, error } = await this.supabaseService.supabase
        .from('projects')
        .select('*')
        .eq('id', projectId)
        .maybeSingle();

      if (!error && data) {
        return data as Project;
      }
    } catch (e) {
      console.warn('Failed to fetch project by ID:', e);
    }
    return null;
  }

  async joinProjectViaInvite(
    projectId: string,
    role: ProjectRole = 'member',
    tokenIssuedAt?: number,
    token?: string
  ): Promise<{ success: boolean; project?: Project; error?: string }> {
    if (token) {
      const verified = await verifySecureInviteToken(token);
      if (!verified) {
        console.warn('[ProjectService] Security rejection: Invitation token verification failed');
        return {
          success: false,
          error: 'Security rejection: Invitation token is invalid, tampered, or expired.'
        };
      }

      if (verified.projectId !== projectId) {
        console.warn('[ProjectService] Security rejection: Token project ID mismatch');
        return {
          success: false,
          error: 'Security rejection: Invitation token does not match target workspace.'
        };
      }

      // Overwrite role directly from HMAC signed payload to prevent client-side privilege escalation
      role = verified.role;
      if (verified.issuedAt) {
        tokenIssuedAt = verified.issuedAt;
      }
    }

    const proj = await this.fetchProjectById(projectId);
    if (!proj) return { success: false, error: 'Project not found.' };

    if (this.isInviteLinkRevoked(projectId, tokenIssuedAt)) {
      return { success: false, error: 'This invite link has been revoked by the project owner.' };
    }

    const currentUser = this.authService.user();
    if (currentUser?.id) {
      const removedKey = `bilo_removed_members_${projectId}`;
      const currentRemovedStr = localStorage.getItem(removedKey) || '[]';
      try {
        const removedList: string[] = JSON.parse(currentRemovedStr);
        const isRemoved = removedList.some(
          id => id.toLowerCase() === currentUser.id.toLowerCase() ||
                (currentUser.email && id.toLowerCase() === currentUser.email.toLowerCase())
        );
        if (isRemoved) {
          console.warn(`[ProjectService] Former collaborator ${currentUser.id} blocked from rejoining project ${projectId}`);
          return {
            success: false,
            error: 'Former collaborators who were removed from this project cannot rejoin via old invite links. Please ask the project owner for a new invitation.'
          };
        }
      } catch (e) {}

      const existingMembers = await this.getProjectMembers(projectId);
      const isAlreadyMember = existingMembers.some(
        m => m.user_id === currentUser.id || (m.user_email && currentUser.email && m.user_email.toLowerCase() === currentUser.email.toLowerCase())
      );

      if (!isAlreadyMember) {
        await this.addProjectMember(projectId, currentUser.id, role, undefined, currentUser.email || undefined);
      }
    }

    if (!this.projects().some(p => p.id === proj.id)) {
      this.projects.update(list => [proj, ...list]);
    }

    this.activeProject.set(proj);
    this.saveToStorage();
    return { success: true, project: proj };
  }

  async getWorkspaceMemberOptions(projectId?: string, currentAssignee?: string): Promise<{ value: string; label: string; icon?: string }[]> {
    const options: { value: string; label: string; icon?: string }[] = [
      { value: 'Unassigned', label: 'Unassigned', icon: 'fi fi-rr-user-slash' }
    ];

    try {
      const currentUser = this.authService.user();
      if (currentUser) {
        const meta = currentUser.user_metadata;
        const currentName = meta?.['display_name'] || meta?.['full_name'] || meta?.['name'] ||
          (currentUser.email ? currentUser.email.split('@')[0].split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ') : 'User');

        if (currentName && currentName !== 'Self') {
          options.push({
            value: currentName,
            label: `${currentName} (You)`,
            icon: 'fi fi-rr-user-check text-emerald'
          });
        }
      }

      if (projectId && projectId !== 'all' && projectId !== 'ALL') {
        const members = await this.getProjectMembers(projectId);
        const existingValues = new Set(options.map(o => o.value.toLowerCase()));

        for (const m of members) {
          let displayName = m.user_name;
          if (!displayName && m.user_email) {
            const parts = m.user_email.split('@')[0];
            displayName = parts.split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
          }
          if (!displayName && m.user_id) {
            if (m.user_id.includes('@')) {
              const parts = m.user_id.split('@')[0];
              displayName = parts.split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
            } else if (!/^[0-9a-f]{8}-[0-9a-f]{4}/i.test(m.user_id)) {
              const clean = m.user_id.replace(/^usr_/, '').replace(/^user_/, '');
              displayName = clean.split(/[\._-]/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
            } else {
              displayName = `Member (${m.user_id.slice(0, 6)})`;
            }
          }

          if (displayName && displayName !== 'Self' && !existingValues.has(displayName.toLowerCase())) {
            existingValues.add(displayName.toLowerCase());
            if (m.user_id) existingValues.add(m.user_id.toLowerCase());

            options.push({
              value: displayName,
              label: `${displayName} (${(m.role || 'member').toUpperCase()})`,
              icon: m.role === 'owner' ? 'fi fi-rr-crown text-purple' : 'fi fi-rr-user text-cyan'
            });
          }
        }
      }
    } catch (e) {
      console.warn('Failed to resolve workspace member options:', e);
    }

    if (currentAssignee && currentAssignee.trim() && currentAssignee.trim() !== 'Self' && currentAssignee.trim() !== 'Unassigned' && !options.some(o => o.value.toLowerCase() === currentAssignee.trim().toLowerCase())) {
      options.push({
        value: currentAssignee.trim(),
        label: currentAssignee.trim(),
        icon: 'fi fi-rr-user'
      });
    }

    return options;
  }
}

