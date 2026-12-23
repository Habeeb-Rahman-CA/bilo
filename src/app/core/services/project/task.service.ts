import { Injectable, signal, Injector } from '@angular/core';
import { SupabaseService } from '../auth/supabase.service';
import { ProjectService } from './project.service';
import { PushNotificationService } from '../platform/push-notification.service';
import { AuthService } from '../auth/auth.service';
import { WorkflowService } from './workflow.service';
import { WebhookService } from '../integrations/webhook.service';
import { AutomationService } from '../integrations/automation.service';
import { ErrorMonitorService } from '../platform/error-monitor.service';
import { Task, TaskComment, TaskStatusHistory, TaskDependency, TaskRelationType, Workflow, PaginatedCommentsResult, TaskType, WebhookEventType, AutomationTriggerType } from '../../models/project.model';
import { sanitizeLabels } from '../../utils/task/label.util';
import { validateAndSanitizeTask } from '../../utils/security/data-validator.util';
import { isValidUuid } from '../../utils/ui/uuid.util';
import { calculateNextRecurrenceDate } from '../../utils/task/recurrence.util';
import { extractMentions } from '../../utils/task/mention.util';
import { extractTaskKeysFromGitRef, GitWorkflowEvent } from '../../utils/project/git-integration.util';
import { getTaskKey } from '../../utils/task/task-key.util';

import { ProgressService } from '../ui/progress.service';

export interface BatchOperationProgress {
  active: boolean;
  current: number;
  total: number;
  percentage: number;
  operation: 'delete' | 'update';
  label: string;
}

@Injectable({
  providedIn: 'root'
})
export class TaskService {
  tasks = signal<Task[]>([]);
  trashedTasks = signal<Task[]>([]);
  trashRetentionDays = signal<number>(this.loadTrashRetentionDays());
  taskComments = signal<Record<string, TaskComment[]>>({});
  taskStatusHistory = signal<Record<string, TaskStatusHistory[]>>({});
  taskDependencies = signal<TaskDependency[]>([]);
  loading = signal<boolean>(false);
  batchProgress = signal<BatchOperationProgress | null>(null);
  concurrentConflictMessage = signal<string>('');
  private conflictToastTimer: any = null;

  triggerConflictNotification(message: string): void {
    if (this.conflictToastTimer) {
      clearTimeout(this.conflictToastTimer);
      this.conflictToastTimer = null;
    }
    this.concurrentConflictMessage.set(message);
    this.conflictToastTimer = setTimeout(() => {
      this.concurrentConflictMessage.set('');
      this.conflictToastTimer = null;
    }, 6000);
  }

  clearConflictNotification(): void {
    if (this.conflictToastTimer) {
      clearTimeout(this.conflictToastTimer);
      this.conflictToastTimer = null;
    }
    this.concurrentConflictMessage.set('');
  }

  constructor(
    private supabaseService: SupabaseService,
    private projectService: ProjectService,
    private pushNotificationService: PushNotificationService,
    private authService: AuthService,
    private progressService: ProgressService,
    private injector?: Injector
  ) {
    this.loadFromStorage();
    this.loadTasksFromSupabase();

    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => {
        this.saveToStorageImmediate();
      });
    }
  }

  normalizeTaskStatuses(tasks: Task[]): { normalized: Task[]; hasChanges: boolean } {
    const validGlobalStatuses = ['Backlog', 'To Do', 'In Progress', 'In Review', 'Done'];

    let projWorkflowsMap: Record<string, any[]> = {};
    if (this.injector) {
      try {
        const workflowService = this.injector.get(WorkflowService);
        if (workflowService) {
          projWorkflowsMap = workflowService.workflowsByProject() || {};
        }
      } catch (e) {}
    }

    let hasChanges = false;
    const normalized = tasks.map(t => {
      const currentStatus = (t.status || '').trim();
      let targetStatus = currentStatus;

      const projKey = t.project_id || 'global';
      const projWorkflows = projWorkflowsMap[projKey] || projWorkflowsMap['global'] || [];
      const matchingWfByWfId = t.workflow_id ? projWorkflows.find(w => w.id === t.workflow_id) : undefined;

      if (matchingWfByWfId) {
        targetStatus = matchingWfByWfId.name;
      } else {
        const matchingWfByName = projWorkflows.find(w => w.name && w.name.toLowerCase() === currentStatus.toLowerCase());
        if (matchingWfByName) {
          targetStatus = matchingWfByName.name;
        } else {
          const exactMatch = validGlobalStatuses.find(s => s.toLowerCase() === currentStatus.toLowerCase());
          if (exactMatch) {
            targetStatus = exactMatch;
          } else {
            const lower = currentStatus.toLowerCase();
            if (lower.includes('backlog')) {
              targetStatus = 'Backlog';
            } else if (lower.includes('todo') || lower === 'to do' || lower === 'open') {
              targetStatus = 'To Do';
            } else if (lower.includes('progress') || lower.includes('doing') || lower === 'wip') {
              targetStatus = 'In Progress';
            } else if (lower.includes('review') || lower.includes('testing')) {
              targetStatus = 'In Review';
            } else if (lower.includes('done') || lower.includes('complete') || lower.includes('closed')) {
              targetStatus = 'Done';
            } else {
              targetStatus = currentStatus || 'Backlog';
            }
          }
        }
      }

      const targetCompleted = targetStatus.toLowerCase() === 'done' || targetStatus.toLowerCase() === 'completed' || t.completed === true;

      if (targetStatus !== currentStatus || t.completed !== targetCompleted || (matchingWfByWfId && t.workflow_id !== matchingWfByWfId.id)) {
        hasChanges = true;
        return {
          ...t,
          status: targetStatus,
          completed: targetCompleted,
          ...(matchingWfByWfId ? { workflow_id: matchingWfByWfId.id } : {})
        };
      }
      return t;
    });

    return { normalized, hasChanges };
  }

  loadFromStorage() {
    localStorage.removeItem('bilo_tasks_data');
    const currentUser = this.authService.user();
    if (!currentUser?.id) {
      this.tasks.set([]);
      this.taskComments.set({});
      this.taskStatusHistory.set({});
      return;
    }

    const cached = localStorage.getItem(`bilo_tasks_data_${currentUser.id}`);
    if (cached) {
      try {
        const data = JSON.parse(cached);
        if (data.tasks && Array.isArray(data.tasks)) {
          const sanitizedTasks = data.tasks
            .map((t: any) => validateAndSanitizeTask(t))
            .filter((t: Task | null): t is Task => t !== null && !t.id.startsWith('task-demo-'));
          const { normalized } = this.normalizeTaskStatuses(sanitizedTasks);
          this.tasks.set(normalized);
          if (data.comments) {
            this.taskComments.set(data.comments);
          }
          if (data.statusHistory) {
            this.taskStatusHistory.set(data.statusHistory);
          }
          if (Array.isArray(data.dependencies)) {
            this.taskDependencies.set(data.dependencies);
          }
          if (Array.isArray(data.trashedTasks)) {
            this.trashedTasks.set(data.trashedTasks);
          }
          return;
        }
      } catch (e) {
        console.error('Failed to parse local tasks cache', e);
      }
    } else {
      this.tasks.set([]);
      this.taskComments.set({});
      this.taskStatusHistory.set({});
    }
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
    const key = `bilo_tasks_data_${currentUser.id}`;

    const payload = {
      tasks: this.tasks(),
      trashedTasks: this.trashedTasks(),
      comments: this.taskComments(),
      statusHistory: this.taskStatusHistory(),
      dependencies: this.taskDependencies()
    };

    try {
      localStorage.setItem(key, JSON.stringify(payload));
    } catch (e: any) {
      console.warn('[TaskService] LocalStorage quota exceeded when saving tasks data. Sanitizing cached attachments...', e);
      try {
        const sanitizedTasks = payload.tasks.map(t => {
          if (t.attachments && t.attachments.length > 0) {
            return {
              ...t,
              attachments: t.attachments.map(att => (att && att.length > 1024) ? '[Attachment cached remotely]' : att)
            };
          }
          return t;
        });

        const fallbackPayload = {
          tasks: sanitizedTasks,
          comments: payload.comments,
          statusHistory: payload.statusHistory
        };

        localStorage.setItem(key, JSON.stringify(fallbackPayload));
      } catch (fallbackErr) {
        console.error('[TaskService] Could not save task cache even after sanitizing attachments:', fallbackErr);
      }
    }
  }

  async loadTasksFromSupabase() {
    if (!this.supabaseService.isOnline() || !this.supabaseService.isConfigured) return;

    const currentUser = this.authService.user();
    if (!currentUser) {
      this.tasks.set([]);
      this.taskComments.set({});
      this.taskStatusHistory.set({});
      return;
    }

    this.loading.set(true);
    try {
      const { data, error } = await this.supabaseService.supabase
        .from('tasks')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false });

      if (!error && data) {
        const remoteTasks = data as Task[];
        const localTasks = this.tasks();

        const remoteTaskMap = new Map<string, Task>();
        remoteTasks.forEach(rt => remoteTaskMap.set(rt.id, rt));

        localTasks.forEach(lt => {
          if (remoteTaskMap.has(lt.id)) {
            const rt = remoteTaskMap.get(lt.id)!;
            const ltTime = lt.updated_at ? new Date(lt.updated_at).getTime() : 0;
            const rtTime = rt.updated_at ? new Date(rt.updated_at).getTime() : 0;

            if (rtTime > ltTime && rt.status.toLowerCase() !== lt.status.toLowerCase()) {
              console.warn(`[ConcurrentEdit] Task "${lt.title}" status changed concurrently on remote (${lt.status} -> ${rt.status}).`);
              this.triggerConflictNotification(
                `Concurrent Edit Conflict: Task "${lt.title}" was updated to "${rt.status}" by another user. Board refreshed.`
              );
            }
          }
        });

        const allRemote = Array.from(remoteTaskMap.values());
        const activeRemote = allRemote.filter(t => !t.deleted_at);
        const trashedRemote = allRemote.filter(t => !!t.deleted_at);
        const { normalized } = this.normalizeTaskStatuses(activeRemote);
        this.tasks.set(normalized);
        this.trashedTasks.set(trashedRemote);
        await this.purgeExpiredTrash();
        await this.loadTaskDependenciesFromSupabase();
        this.pushNotificationService?.checkScheduledDeadlines?.(normalized, []);
        this.saveToStorage();
      } else if (error) {
        console.warn('[TaskService] Could not fetch tasks from Supabase:', error.message);
      }
    } catch (e) {
      console.warn('Could not load tasks from Supabase', e);
    } finally {
      this.loading.set(false);
    }
  }

  validateWorkflowId(projectId: string, workflowId?: string, status?: string): string | undefined {
    if (!workflowId) return undefined;

    try {
      let projWorkflows: any[] = [];
      if (this.injector) {
        try {
          const workflowService = this.injector.get(WorkflowService);
          if (workflowService) {
            projWorkflows = workflowService.getWorkflowsForProject(projectId) || [];
          }
        } catch (e) {}
      }

      if (projWorkflows.length > 0) {
        const match = projWorkflows.find(w => w.id === workflowId || (w.id && w.id.toLowerCase() === workflowId.toLowerCase()));
        if (match) {
          return match.id;
        }

        if (status) {
          const statusMatch = projWorkflows.find(w => w.name && w.name.toLowerCase() === status.trim().toLowerCase());
          if (statusMatch) {
            return statusMatch.id;
          }
        }
      }

      if (isValidUuid(workflowId)) {
        return workflowId;
      }
    } catch (e) {
      if (isValidUuid(workflowId)) {
        return workflowId;
      }
    }

    console.warn(`[TaskService] Invalid workflow_id "${workflowId}" rejected for project "${projectId}". Setting workflow_id to undefined.`);
    return undefined;
  }

  async createTask(taskData: Partial<Task>): Promise<Task> {
    const newId = crypto.randomUUID();

    let finalProjectId = taskData.project_id || '';
    if (!finalProjectId || finalProjectId === 'ALL' || !isValidUuid(finalProjectId)) {
      const activeProj = this.projectService.activeProject() || this.projectService.projects()[0];
      if (activeProj) {
        finalProjectId = activeProj.id;
      }
    }

    const callerRole = this.projectService?.getUserRole?.(finalProjectId);
    if (callerRole && !this.projectService.can('create_task', finalProjectId)) {
      throw new Error(`Permission denied: ${callerRole.toUpperCase()} role cannot create tasks.`);
    }

    let initialStatus = (taskData.status || 'Backlog').trim();
    const exactMatch = ['Backlog', 'To Do', 'In Progress', 'In Review', 'Done'].find(s => s.toLowerCase() === initialStatus.toLowerCase());
    if (exactMatch) {
      initialStatus = exactMatch;
    } else {
      const lower = initialStatus.toLowerCase();
      if (lower.includes('backlog')) initialStatus = 'Backlog';
      else if (lower.includes('todo') || lower === 'to do' || lower === 'open') initialStatus = 'To Do';
      else if (lower.includes('progress') || lower.includes('doing')) initialStatus = 'In Progress';
      else if (lower.includes('review')) initialStatus = 'In Review';
      else if (lower.includes('done') || lower.includes('complete')) initialStatus = 'Done';
      else initialStatus = initialStatus || 'Backlog';
    }

    const currentUser = this.authService.user();
    const cleanTitle = (taskData.title || '').trim();
    const finalTitle = cleanTitle.length > 0 ? cleanTitle : 'Untitled Task';

    // Calculate unique, collision-free position for the new task in its column/project
    const columnTasks = this.tasks().filter(
      t => t.project_id === finalProjectId && t.status.toLowerCase() === initialStatus.toLowerCase()
    );
    const maxPos = columnTasks.reduce((max, t) => Math.max(max, typeof t.position === 'number' ? t.position : 0), -1);
    let targetPosition = typeof taskData.position === 'number' ? taskData.position : maxPos + 1;
    while (columnTasks.some(t => t.position === targetPosition)) {
      targetPosition++;
    }

    const validatedWorkflowId = this.validateWorkflowId(
      finalProjectId,
      taskData.workflow_id,
      initialStatus
    );

    const newTask: Task = {
      id: newId,
      project_id: finalProjectId,
      workflow_id: validatedWorkflowId,
      user_id: currentUser?.id,
      title: finalTitle,
      description: taskData.description || '',
      type: taskData.type || 'task',
      status: initialStatus,
      priority: taskData.priority || 'medium',
      severity: taskData.severity,
      reproducibility: taskData.reproducibility,
      reporter: taskData.reporter || currentUser?.email || 'User',
      is_app_report: taskData.is_app_report || false,
      report_category: taskData.report_category,
      labels: sanitizeLabels(taskData.labels),
      attachments: taskData.attachments || [],
      assignee: taskData.assignee || 'Unassigned',
      start_date: taskData.start_date || '',
      due_date: taskData.due_date || '',
      position: targetPosition,
      is_next: taskData.is_next || false,
      completed: initialStatus.toLowerCase() === 'done' || initialStatus.toLowerCase() === 'completed',
      story_points: taskData.story_points,
      estimated_hours: taskData.estimated_hours,
      remaining_hours: taskData.remaining_hours !== undefined ? taskData.remaining_hours : taskData.estimated_hours,
      logged_hours: taskData.logged_hours ?? 0,
      parent_id: taskData.parent_id || undefined,
      milestone_id: taskData.milestone_id || undefined,
      sprint_id: taskData.sprint_id || undefined,
      release_id: taskData.release_id || undefined,
      recurrence_rule: taskData.recurrence_rule && taskData.recurrence_rule !== 'none' ? taskData.recurrence_rule : undefined,
      recurrence_interval: taskData.recurrence_interval,
      recurrence_unit: taskData.recurrence_unit,
      recurrence_end_date: taskData.recurrence_end_date || undefined,
      custom_field_values: taskData.custom_field_values ? { ...taskData.custom_field_values } : undefined,
      acceptance_criteria: Array.isArray(taskData.acceptance_criteria) ? taskData.acceptance_criteria.map(c => ({ ...c })) : [],
      git_links: taskData.git_links ? { ...taskData.git_links } : undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    this.tasks.update(list => [newTask, ...list]);

    const payload: any = {
      id: newTask.id,
      title: newTask.title,
      description: newTask.description,
      type: newTask.type,
      status: newTask.status,
      priority: newTask.priority,
      severity: newTask.severity,
      reproducibility: newTask.reproducibility,
      reporter: newTask.reporter,
      is_app_report: newTask.is_app_report,
      report_category: newTask.report_category,
      labels: newTask.labels,
      attachments: newTask.attachments,
      assignee: newTask.assignee,
      start_date: newTask.start_date && newTask.start_date.trim() !== '' ? newTask.start_date : null,
      due_date: newTask.due_date && newTask.due_date.trim() !== '' ? newTask.due_date : null,
      completed: newTask.completed,
      story_points: newTask.story_points ?? null,
      estimated_hours: newTask.estimated_hours ?? null,
      remaining_hours: newTask.remaining_hours ?? null,
      logged_hours: newTask.logged_hours ?? 0,
      parent_id: newTask.parent_id || null,
      milestone_id: newTask.milestone_id && isValidUuid(newTask.milestone_id) ? newTask.milestone_id : null,
      sprint_id: newTask.sprint_id && isValidUuid(newTask.sprint_id) ? newTask.sprint_id : null,
      release_id: newTask.release_id && isValidUuid(newTask.release_id) ? newTask.release_id : null,
      recurrence_rule: newTask.recurrence_rule || null,
      recurrence_interval: newTask.recurrence_interval ?? null,
      recurrence_unit: newTask.recurrence_unit || null,
      recurrence_end_date: newTask.recurrence_end_date && newTask.recurrence_end_date.trim() !== '' ? newTask.recurrence_end_date : null,
      custom_field_values: newTask.custom_field_values || {},
      acceptance_criteria: newTask.acceptance_criteria || [],
      git_links: newTask.git_links || {}
    };
    // Only include project_id when it is a valid UUID — never send null which
    // violates the NOT NULL DB constraint and causes a 23502 error on upsert.
    if (isValidUuid(newTask.project_id)) {
      payload.project_id = newTask.project_id;
    }
    if (currentUser?.id) {
      payload.user_id = currentUser.id;
    }
    await this.persistCreateTask(payload);

    const historyEntry: TaskStatusHistory = {
      id: crypto.randomUUID(),
      task_id: newTask.id,
      user_id: currentUser?.id,
      from_status: '',
      to_status: initialStatus,
      action_type: 'created',
      details: `Created task with initial status "${initialStatus}"`,
      changed_by: currentUser?.id || (currentUser?.email ? currentUser.email.split('@')[0] : 'User'),
      created_at: newTask.created_at
    };
    this.recordStatusHistory(historyEntry);

    this.projectService.logActivity(newTask.project_id, 'Task Created', `Created task "${newTask.title}"`);
    this.pushNotificationService.notifyTaskCreated(newTask.title);
    this.emitWebhookEvent(newTask.project_id, 'task.created', { task: newTask });
    this.emitAutomationTrigger('task_created', newTask);
    if (newTask.priority === 'urgent') {
      this.emitAutomationTrigger('priority_changed', newTask);
    }
    return newTask;
  }

  private emitAutomationTrigger(trigger: AutomationTriggerType, task: Task) {
    if (!task?.project_id || !this.injector) return;
    try {
      const automationService = this.injector.get(AutomationService, null);
      automationService?.evaluateTrigger?.(trigger, task);
    } catch {}
  }

  private emitWebhookEvent(projectId: string | undefined, event: WebhookEventType, data: Record<string, any>) {
    if (!projectId || !this.injector) return;
    try {
      const webhookService = this.injector.get(WebhookService, null);
      webhookService?.dispatchEvent?.(projectId, event, data);
    } catch {}
  }

  async updateTask(id: string, updates: Partial<Task>, expectedUpdatedAt?: string): Promise<Task | null> {
    const existingTask = this.tasks().find(t => t.id === id);
    if (!existingTask) return null;

    if (expectedUpdatedAt && existingTask.updated_at && expectedUpdatedAt !== existingTask.updated_at) {
      console.warn(`[ConcurrentEdit] Base timestamp mismatch for task "${existingTask.title}". Expected: ${expectedUpdatedAt}, Actual: ${existingTask.updated_at}`);
      this.triggerConflictNotification(
        `Concurrent Edit Conflict: Task "${existingTask.title}" was modified by another user. Edits canceled.`
      );
      return null;
    }

    const newStatus = updates.status !== undefined ? updates.status : existingTask.status;
    const targetCompleted = updates.status !== undefined
      ? (newStatus.toLowerCase() === 'done' || newStatus.toLowerCase() === 'completed')
      : (updates.completed !== undefined ? updates.completed : existingTask.completed);

    const updatedFields: any = {
      ...updates,
      status: newStatus,
      completed: targetCompleted,
      updated_at: new Date().toISOString()
    };

    if (updates.title !== undefined) {
      const cleanTitle = updates.title.trim();
      updatedFields.title = cleanTitle.length > 0 ? cleanTitle : (existingTask.title || 'Untitled Task');
    }

    if (updates.labels !== undefined) {
      updatedFields.labels = sanitizeLabels(updates.labels);
    }

    if (updates.workflow_id !== undefined) {
      const validWfId = this.validateWorkflowId(
        existingTask.project_id,
        updates.workflow_id,
        updates.status || existingTask.status
      );
      updatedFields.workflow_id = validWfId;
    }

    let updatedTask: Task | null = null;
    this.tasks.update(list => list.map(t => {
      if (t.id === id) {
        updatedTask = { ...t, ...updatedFields } as Task;
        return updatedTask;
      }
      return t;
    }));

    if (updatedTask) {
      const taskObj: Task = updatedTask;
      const currentUser = this.authService.user();
      const userId = currentUser?.id;
      const updaterName = userId || (currentUser?.email ? currentUser.email.split('@')[0] : (taskObj.assignee || 'User'));

      // 1) Status Change
      if (updates.status && existingTask && updates.status.trim().toLowerCase() !== existingTask.status.trim().toLowerCase()) {
        const historyEntry: TaskStatusHistory = {
          id: crypto.randomUUID(),
          task_id: id,
          user_id: userId,
          from_status: existingTask.status,
          to_status: updates.status,
          action_type: 'status',
          details: `Moved status from "${existingTask.status}" to "${updates.status}"`,
          changed_by: updaterName,
          created_at: new Date().toISOString()
        };
        this.recordStatusHistory(historyEntry);
        this.projectService.logActivity(taskObj.project_id, 'Status Updated', `Task "${taskObj.title}" moved to ${updates.status}`);
        this.pushNotificationService.notifyTaskStatusChanged(taskObj.title, existingTask.status, updates.status);
      }

      // 2) Assignee Change
      if (updates.assignee !== undefined && updates.assignee !== existingTask.assignee) {
        const oldVal = existingTask.assignee || 'Unassigned';
        const newVal = updates.assignee || 'Unassigned';
        this.recordStatusHistory({
          id: crypto.randomUUID(),
          task_id: id,
          user_id: userId,
          from_status: taskObj.status,
          to_status: taskObj.status,
          action_type: 'assignee',
          details: `Changed assignee from "${oldVal}" to "${newVal}"`,
          changed_by: updaterName,
          created_at: new Date().toISOString()
        });
        if (newVal !== 'Unassigned') {
          this.pushNotificationService?.notifyTaskAssigned?.(taskObj.title, newVal);
        }
      }

      // 3) Priority Change
      if (updates.priority !== undefined && updates.priority !== existingTask.priority) {
        this.recordStatusHistory({
          id: crypto.randomUUID(),
          task_id: id,
          user_id: userId,
          from_status: taskObj.status,
          to_status: taskObj.status,
          action_type: 'priority',
          details: `Changed priority to "${updates.priority.toUpperCase()}"`,
          changed_by: updaterName,
          created_at: new Date().toISOString()
        });
        this.pushNotificationService?.notifyPriorityChanged?.(
          taskObj.title,
          existingTask.priority || 'medium',
          updates.priority
        );
      }

      // 4) Title Change
      if (updates.title !== undefined && updates.title.trim() !== existingTask.title.trim()) {
        this.recordStatusHistory({
          id: crypto.randomUUID(),
          task_id: id,
          user_id: userId,
          from_status: taskObj.status,
          to_status: taskObj.status,
          action_type: 'title',
          details: `Updated title to "${updates.title.trim()}"`,
          changed_by: updaterName,
          created_at: new Date().toISOString()
        });
      }

      // 5) Description Change
      if (updates.description !== undefined && updates.description !== existingTask.description) {
        this.recordStatusHistory({
          id: crypto.randomUUID(),
          task_id: id,
          user_id: userId,
          from_status: taskObj.status,
          to_status: taskObj.status,
          action_type: 'description',
          details: `Updated task description`,
          changed_by: updaterName,
          created_at: new Date().toISOString()
        });
      }

      // 6) Due Date Change
      if (updates.due_date !== undefined && updates.due_date !== existingTask.due_date) {
        const dateVal = updates.due_date ? updates.due_date : 'None';
        this.recordStatusHistory({
          id: crypto.randomUUID(),
          task_id: id,
          user_id: userId,
          from_status: taskObj.status,
          to_status: taskObj.status,
          action_type: 'due_date',
          details: `Updated due date to ${dateVal}`,
          changed_by: updaterName,
          created_at: new Date().toISOString()
        });
      }

      // 7) Attachments Change
      if (updates.attachments !== undefined) {
        const oldCount = (existingTask.attachments || []).length;
        const newCount = (updates.attachments || []).length;
        if (newCount > oldCount) {
          this.recordStatusHistory({
            id: crypto.randomUUID(),
            task_id: id,
            user_id: userId,
            from_status: taskObj.status,
            to_status: taskObj.status,
            action_type: 'attachment',
            details: `Attached ${newCount - oldCount} screenshot/file(s)`,
            changed_by: updaterName,
            created_at: new Date().toISOString()
          });
        }
      }

      // 8) GitHub / GitLab / CI/CD Link Change
      if (updates.git_links !== undefined) {
        const prev = existingTask.git_links || {};
        const next = updates.git_links || {};
        const changes: string[] = [];
        if (next.branch && next.branch !== prev.branch) changes.push(`Branch ${next.branch} linked`);
        if (next.pr_number && next.pr_number !== prev.pr_number) changes.push(`PR ${next.pr_number.startsWith('#') ? next.pr_number : '#' + next.pr_number} linked`);
        if (next.pr_status && next.pr_status !== prev.pr_status) changes.push(`PR status → ${next.pr_status.toUpperCase()}`);
        if (next.commit_sha && next.commit_sha !== prev.commit_sha) changes.push(`Commit ${next.commit_sha} linked`);
        if (next.build_status && next.build_status !== prev.build_status) changes.push(`Build → ${next.build_status.toUpperCase()}`);
        if (next.deployment_status && next.deployment_status !== prev.deployment_status) changes.push(`Deploy → ${next.deployment_status.toUpperCase()}`);
        if (changes.length > 0) {
          this.recordStatusHistory({
            id: crypto.randomUUID(),
            task_id: id,
            user_id: userId,
            from_status: taskObj.status,
            to_status: taskObj.status,
            action_type: 'git_link',
            details: changes.join(' • '),
            changed_by: updaterName,
            created_at: new Date().toISOString()
          });
        }
      }

      // 9) Effort / Time Logged Change
      if (updates.logged_hours !== undefined && updates.logged_hours !== existingTask.logged_hours) {
        this.recordStatusHistory({
          id: crypto.randomUUID(),
          task_id: id,
          user_id: userId,
          from_status: taskObj.status,
          to_status: taskObj.status,
          action_type: 'effort',
          details: `Logged effort updated to ${updates.logged_hours}h`,
          changed_by: updaterName,
          created_at: new Date().toISOString()
        });
      }

      this.saveToStorage();

      const payloadFields = { ...updatedFields };
      if ('start_date' in payloadFields && (!payloadFields.start_date || (typeof payloadFields.start_date === 'string' && payloadFields.start_date.trim() === ''))) {
        (payloadFields as any).start_date = null;
      }
      if ('due_date' in payloadFields && (!payloadFields.due_date || (typeof payloadFields.due_date === 'string' && payloadFields.due_date.trim() === ''))) {
        (payloadFields as any).due_date = null;
      }
      if ('workflow_id' in payloadFields && (!payloadFields.workflow_id || !isValidUuid(payloadFields.workflow_id))) {
        (payloadFields as any).workflow_id = null;
      }
      if ('parent_id' in payloadFields && (!payloadFields.parent_id || !isValidUuid(payloadFields.parent_id))) {
        (payloadFields as any).parent_id = null;
      }
      if ('milestone_id' in payloadFields && (!payloadFields.milestone_id || !isValidUuid(payloadFields.milestone_id))) {
        (payloadFields as any).milestone_id = null;
      }
      if ('sprint_id' in payloadFields && (!payloadFields.sprint_id || !isValidUuid(payloadFields.sprint_id))) {
        (payloadFields as any).sprint_id = null;
      }
      if ('release_id' in payloadFields && (!payloadFields.release_id || !isValidUuid(payloadFields.release_id))) {
        (payloadFields as any).release_id = null;
      }
      if ('recurrence_end_date' in payloadFields && (!payloadFields.recurrence_end_date || (typeof payloadFields.recurrence_end_date === 'string' && payloadFields.recurrence_end_date.trim() === ''))) {
        (payloadFields as any).recurrence_end_date = null;
      }
      await this.persistUpdateTask(id, payloadFields);

      // Auto-spawn next occurrence when a recurring task is completed
      const finalTask = updatedTask as Task;
      this.emitWebhookEvent(finalTask.project_id, 'task.updated', {
        task: finalTask,
        previous: existingTask
      });
      if (!existingTask.completed && finalTask.completed) {
        this.emitWebhookEvent(finalTask.project_id, 'task.completed', { task: finalTask });
      }
      if (updates.assignee !== undefined && updates.assignee !== existingTask.assignee) {
        this.emitWebhookEvent(finalTask.project_id, 'task.assigned', {
          task: finalTask,
          assignee: finalTask.assignee,
          previous_assignee: existingTask.assignee
        });
        this.emitAutomationTrigger('assignee_changed', finalTask);
      }
      if (updates.status !== undefined && updates.status !== existingTask.status) {
        this.emitAutomationTrigger('status_changed', finalTask);
      }
      if (updates.priority !== undefined && updates.priority !== existingTask.priority) {
        this.emitAutomationTrigger('priority_changed', finalTask);
      }
      if (
        updates.git_links?.pr_status === 'merged' &&
        existingTask.git_links?.pr_status !== 'merged'
      ) {
        this.emitAutomationTrigger('pr_merged', finalTask);
      }
      if (
        !existingTask.completed &&
        finalTask.completed &&
        finalTask.recurrence_rule &&
        finalTask.recurrence_rule !== 'none'
      ) {
        const nextDue = calculateNextRecurrenceDate(
          finalTask.due_date || new Date().toISOString().slice(0, 10),
          finalTask.recurrence_rule,
          finalTask.recurrence_interval || 1,
          finalTask.recurrence_unit || 'weeks',
          finalTask.recurrence_end_date
        );
        if (nextDue) {
          let nextStart: string | undefined = undefined;
          if (finalTask.start_date && finalTask.due_date) {
            const durMs = new Date(finalTask.due_date + 'T00:00:00').getTime() - new Date(finalTask.start_date + 'T00:00:00').getTime();
            const durDays = Math.max(0, Math.round(durMs / 86400000));
            const sDate = new Date(nextDue + 'T00:00:00');
            sDate.setDate(sDate.getDate() - durDays);
            nextStart = `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')}`;
          }
          await this.createTask({
            project_id: finalTask.project_id,
            title: finalTask.title,
            description: finalTask.description,
            type: finalTask.type,
            status: 'To Do',
            priority: finalTask.priority,
            assignee: finalTask.assignee,
            labels: finalTask.labels ? [...finalTask.labels] : [],
            story_points: finalTask.story_points,
            estimated_hours: finalTask.estimated_hours,
            milestone_id: finalTask.milestone_id,
            parent_id: finalTask.parent_id,
            start_date: nextStart,
            due_date: nextDue,
            recurrence_rule: finalTask.recurrence_rule,
            recurrence_interval: finalTask.recurrence_interval,
            recurrence_unit: finalTask.recurrence_unit,
            recurrence_end_date: finalTask.recurrence_end_date
          });
        }
      }
    }

    return updatedTask;
  }

  getParentTask(task: Task | undefined | null): Task | undefined {
    if (!task || !task.parent_id) return undefined;
    return this.tasks().find(t => t.id === task.parent_id);
  }

  getChildTasks(taskId: string): Task[] {
    if (!taskId) return [];
    return this.tasks().filter(t => t.parent_id === taskId);
  }

  getDescendantTasks(taskId: string, tasksOverride?: Task[]): Task[] {
    if (!taskId) return [];
    const allTasks = tasksOverride ?? this.tasks();
    const visited = new Set<string>([taskId]);
    const descendants: Task[] = [];
    const queue: string[] = [taskId];

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      for (const t of allTasks) {
        if (t.parent_id === currentId && !visited.has(t.id)) {
          visited.add(t.id);
          descendants.push(t);
          queue.push(t.id);
        }
      }
    }
    return descendants;
  }

  getSubtaskProgress(taskId: string, tasksOverride?: Task[]): { completed: number; total: number; percent: number } {
    const descendants = this.getDescendantTasks(taskId, tasksOverride);
    const total = descendants.length;
    if (total === 0) {
      return { completed: 0, total: 0, percent: 0 };
    }
    const completed = descendants.filter(t => t.completed || t.status.toLowerCase() === 'done').length;
    return {
      completed,
      total,
      percent: Math.round((completed / total) * 100)
    };
  }

  getValidParentOptions(projectTasks: Task[], currentTaskType: TaskType, currentTaskId?: string): Task[] {
    const candidateTasks = projectTasks.filter(t => t.id !== currentTaskId);
    switch (currentTaskType) {
      case 'epic':
        return [];
      case 'story':
        return candidateTasks.filter(t => t.type === 'epic');
      case 'task':
        return candidateTasks.filter(t => t.type === 'story' || t.type === 'epic');
      case 'bug':
        return candidateTasks.filter(t => t.type === 'story' || t.type === 'task' || t.type === 'epic');
      default:
        return [];
    }
  }

  async restoreTask(id: string): Promise<Task | null> {
    const existingTask = this.tasks().find(t => t.id === id);
    if (!existingTask) return null;

    let projWorkflows: Workflow[] = [];
    if (this.injector) {
      try {
        const workflowService = this.injector.get(WorkflowService);
        if (workflowService) {
          projWorkflows = workflowService.getWorkflowsForProject(existingTask.project_id) || [];
        }
      } catch (e) {}
    }

    if (projWorkflows.length === 0) {
      projWorkflows = [
        { id: 'wf-backlog', project_id: existingTask.project_id || 'global', name: 'Backlog', color: '#64748b', position: 0, created_at: '' },
        { id: 'wf-todo', project_id: existingTask.project_id || 'global', name: 'To Do', color: '#3b82f6', position: 1, created_at: '' },
        { id: 'wf-in-progress', project_id: existingTask.project_id || 'global', name: 'In Progress', color: '#eab308', position: 2, created_at: '' },
        { id: 'wf-in-review', project_id: existingTask.project_id || 'global', name: 'In Review', color: '#a855f7', position: 3, created_at: '' },
        { id: 'wf-done', project_id: existingTask.project_id || 'global', name: 'Done', color: '#22c55e', position: 4, created_at: '' }
      ];
    }

    const isDoneStatus = (statusName?: string) => {
      if (!statusName) return false;
      const s = statusName.trim().toLowerCase();
      return s === 'done' || s === 'completed' || s === 'closed';
    };

    // 1. Check task's status history for the most recent non-completed status that exists in current project workflow
    let targetWf: Workflow | undefined;
    const historyList = this.taskStatusHistory()[id] || [];
    if (historyList.length > 0) {
      for (let i = historyList.length - 1; i >= 0; i--) {
        const fromStatus = historyList[i].from_status;
        if (fromStatus && !isDoneStatus(fromStatus)) {
          const match = projWorkflows.find(w => w.name.trim().toLowerCase() === fromStatus.trim().toLowerCase() && !isDoneStatus(w.name));
          if (match) {
            targetWf = match;
            break;
          }
        }
      }
    }

    // 2. If no valid status from history, check if existingTask.status is non-completed and exists in workflow
    if (!targetWf && existingTask.status && !isDoneStatus(existingTask.status)) {
      targetWf = projWorkflows.find(w => w.name.trim().toLowerCase() === existingTask.status.trim().toLowerCase() && !isDoneStatus(w.name));
    }

    // 3. Otherwise, look for an explicit "To Do" / "todo" or "In Progress" column
    if (!targetWf) {
      targetWf = projWorkflows.find(w => {
        const name = w.name.trim().toLowerCase();
        return (name === 'to do' || name === 'todo' || name === 'in progress') && !isDoneStatus(w.name);
      });
    }

    // 4. Otherwise, look for "Backlog" column
    if (!targetWf) {
      targetWf = projWorkflows.find(w => {
        const name = w.name.trim().toLowerCase();
        return name === 'backlog' && !isDoneStatus(w.name);
      });
    }

    // 5. Otherwise, pick the first non-completed workflow column in current column order
    if (!targetWf) {
      targetWf = projWorkflows.find(w => !isDoneStatus(w.name));
    }

    // 5. Fallback to first workflow column
    if (!targetWf && projWorkflows.length > 0) {
      targetWf = projWorkflows[0];
    }

    const targetStatus = targetWf ? targetWf.name : 'To Do';
    const targetWorkflowId = targetWf ? targetWf.id : undefined;

    const updated = await this.updateTask(id, {
      completed: false,
      status: targetStatus,
      workflow_id: targetWorkflowId
    });

    if (updated) {
      this.projectService.logActivity(existingTask.project_id, 'Task Restored', `Restored task "${existingTask.title}" to "${targetStatus}" status`);
    }

    return updated;
  }

  recordStatusHistory(entry: TaskStatusHistory) {
    const currentUser = this.authService.user();
    const userId = entry.user_id || currentUser?.id;
    const finalChangedBy = entry.user_id ? entry.user_id : (currentUser?.id || entry.changed_by || 'User');

    const updatedEntry: TaskStatusHistory = {
      ...entry,
      user_id: userId,
      changed_by: finalChangedBy
    };

    this.taskStatusHistory.update(map => ({
      ...map,
      [updatedEntry.task_id]: [...(map[updatedEntry.task_id] || []), updatedEntry]
    }));
    this.saveToStorage();
    this.persistStatusHistory(updatedEntry).catch(err =>
      console.warn('[TaskService] Failed to persist status history:', err)
    );
  }

  async loadStatusHistoryForTask(taskId: string, forceFetch: boolean = false): Promise<TaskStatusHistory[]> {
    const cachedHistory = this.taskStatusHistory()[taskId];

    if (!forceFetch && cachedHistory !== undefined) {
      if (this.supabaseService.isOnline()) {
        this.fetchStatusHistoryFromRemote(taskId).catch(err =>
          console.warn('[TaskService] Background status history refresh failed:', err)
        );
      }
      return cachedHistory;
    }

    if (this.supabaseService.isOnline()) {
      return await this.fetchStatusHistoryFromRemote(taskId);
    }

    return cachedHistory || [];
  }

  private async fetchStatusHistoryFromRemote(taskId: string): Promise<TaskStatusHistory[]> {
    const localList = this.taskStatusHistory()[taskId] || [];

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const { data, error } = await this.supabaseService.supabase
          .from('task_status_history')
          .select('*')
          .eq('task_id', taskId)
          .order('created_at', { ascending: false });

        if (!error && data) {
          const remoteHistory = (data as TaskStatusHistory[])
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

          this.taskStatusHistory.update(map => ({
            ...map,
            [taskId]: remoteHistory
          }));
          this.saveToStorage();
          return remoteHistory;
        }
      } catch (e) {
        // fallback
      }
    }

    if (localList.length === 0) {
      const task = this.tasks().find(t => t.id === taskId);
      if (task) {
        return [
          {
            id: 'init-' + task.id,
            task_id: task.id,
            user_id: task.user_id,
            from_status: '',
            to_status: task.status,
            changed_by: task.user_id || task.assignee || 'Self',
            created_at: task.created_at
          }
        ];
      }
    }

    return [...localList].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  async deleteTask(id: string): Promise<boolean> {
    return await this.moveTaskToTrash(id);
  }

  private loadTrashRetentionDays(): number {
    if (typeof localStorage === 'undefined') return 30;
    const saved = Number(localStorage.getItem('bilo_trash_retention_days'));
    return saved && saved > 0 ? saved : 30;
  }

  setTrashRetentionDays(days: number) {
    if (!days || days < 1) return;
    this.trashRetentionDays.set(days);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('bilo_trash_retention_days', String(days));
    }
    this.purgeExpiredTrash();
  }

  getDaysUntilPermanentDelete(task: Task): number {
    if (!task.deleted_at) return this.trashRetentionDays();
    const deletedMs = new Date(task.deleted_at).getTime();
    if (isNaN(deletedMs)) return this.trashRetentionDays();
    const ageDays = Math.floor((Date.now() - deletedMs) / 86400000);
    return Math.max(0, this.trashRetentionDays() - ageDays);
  }

  async moveTaskToTrash(id: string): Promise<boolean> {
    const existing = this.tasks().find(t => t.id === id);
    if (!existing) return false;

    const callerRole = this.projectService?.getUserRole?.(existing.project_id);
    if (callerRole && !this.projectService.can('delete_task', existing.project_id)) {
      console.warn(`[TaskService] moveTaskToTrash blocked: ${callerRole} role cannot delete tasks.`);
      return false;
    }

    const deletedAt = new Date().toISOString();
    const trashedTask: Task = { ...existing, deleted_at: deletedAt, updated_at: deletedAt };

    // Soft-delete in Supabase (sets deleted_at)
    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured && this.supabaseService.supabase) {
      try {
        const { error } = await this.supabaseService.supabase
          .from('tasks')
          .update({ deleted_at: deletedAt, updated_at: deletedAt })
          .eq('id', id);

        if (error && error.code !== 'PGRST204') {
          console.error('[TaskService] Soft delete (Move to Trash) failed:', error.message);
          return false;
        }
      } catch (e) {
        console.error('[TaskService] Move to Trash exception:', e);
        return false;
      }
    }

    this.projectService.logActivity(existing.project_id, 'Moved to Trash', `Moved task "${existing.title}" to Trash`);
    this.tasks.update(list => list.filter(t => t.id !== id));
    this.trashedTasks.update(list => [trashedTask, ...list.filter(t => t.id !== id)]);
    this.saveToStorage();
    return true;
  }

  async restoreFromTrash(id: string): Promise<Task | null> {
    const trashed = this.trashedTasks().find(t => t.id === id);
    if (!trashed) return null;

    const now = new Date().toISOString();
    const restored: Task = { ...trashed, deleted_at: null, updated_at: now };

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured && this.supabaseService.supabase) {
      try {
        await this.supabaseService.supabase
          .from('tasks')
          .update({ deleted_at: null, updated_at: now })
          .eq('id', id);
      } catch (e) {
        console.error('[TaskService] Restore from Trash exception:', e);
      }
    }

    this.trashedTasks.update(list => list.filter(t => t.id !== id));
    this.tasks.update(list => [restored, ...list.filter(t => t.id !== id)]);
    this.projectService.logActivity(restored.project_id, 'Restored from Trash', `Restored task "${restored.title}" from Trash`);
    this.saveToStorage();
    return restored;
  }

  async permanentlyDeleteTask(id: string): Promise<boolean> {
    const existing = this.trashedTasks().find(t => t.id === id) || this.tasks().find(t => t.id === id);
    if (!existing) return false;

    const callerRole = this.projectService?.getUserRole?.(existing.project_id);
    if (callerRole && !this.projectService.can('delete_task', existing.project_id)) {
      console.warn(`[TaskService] permanentlyDeleteTask blocked: ${callerRole} role cannot delete tasks.`);
      return false;
    }

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured && this.supabaseService.supabase) {
      try {
        const { error } = await this.supabaseService.supabase
          .from('tasks')
          .delete()
          .eq('id', id);
        if (error) {
          console.error('[TaskService] Permanent task deletion failed:', error.message);
          return false;
        }
      } catch (e) {
        console.error('[TaskService] Permanent task deletion exception:', e);
        return false;
      }
    }

    this.projectService.logActivity(existing.project_id, 'Task Permanently Deleted', `Permanently deleted task "${existing.title}"`);
    this.tasks.update(list => list.filter(t => t.id !== id));
    this.trashedTasks.update(list => list.filter(t => t.id !== id));
    this.taskComments.update(map => {
      if (!(id in map)) return map;
      const updated = { ...map };
      delete updated[id];
      return updated;
    });
    this.taskStatusHistory.update(map => {
      if (!(id in map)) return map;
      const updated = { ...map };
      delete updated[id];
      return updated;
    });
    this.taskDependencies.update(list =>
      list.filter(d => d.source_task_id !== id && d.target_task_id !== id)
    );
    this.saveToStorage();
    return true;
  }

  async emptyTrash(projectId?: string): Promise<number> {
    const targets = this.trashedTasks().filter(t => !projectId || t.project_id === projectId);
    let count = 0;
    for (const t of targets) {
      const ok = await this.permanentlyDeleteTask(t.id);
      if (ok) count++;
    }
    return count;
  }

  async purgeExpiredTrash(): Promise<number> {
    const retentionMs = this.trashRetentionDays() * 86400000;
    const now = Date.now();
    const expired = this.trashedTasks().filter(t => {
      if (!t.deleted_at) return false;
      const deletedMs = new Date(t.deleted_at).getTime();
      return !isNaN(deletedMs) && now - deletedMs >= retentionMs;
    });
    let purged = 0;
    for (const t of expired) {
      const ok = await this.permanentlyDeleteTask(t.id);
      if (ok) purged++;
    }
    return purged;
  }

  async batchDeleteTasks(ids: string[]): Promise<void> {
    if (!ids || ids.length === 0) return;

    const idSet = new Set(ids);
    const existingTasks = this.tasks().filter(t => idSet.has(t.id));
    if (existingTasks.length === 0) return;

    const total = existingTasks.length;
    const progressId = `batch-delete-${Date.now()}`;
    this.progressService.start(progressId, 'batch', `Batch Delete Tasks`, {
      message: `Deleting ${total} task${total > 1 ? 's' : ''}...`,
      totalSteps: total
    });
    this.batchProgress.set({
      active: true,
      current: 0,
      total,
      percentage: 0,
      operation: 'delete',
      label: `Deleting ${total} task${total > 1 ? 's' : ''}...`
    });

    try {
      // Log batch activity
      const firstProjId = existingTasks[0].project_id;
      this.projectService.logActivity(
        firstProjId,
        'Batch Delete',
        `Permanently deleted ${existingTasks.length} task${existingTasks.length > 1 ? 's' : ''}`
      );

      const chunkSize = 50;
      const idArray = Array.from(idSet);

      for (let i = 0; i < idArray.length; i += chunkSize) {
        const chunk = idArray.slice(i, i + chunkSize);
        const chunkSet = new Set(chunk);

        // 1) Filter tasks for chunk
        this.tasks.update(list => list.filter(t => !chunkSet.has(t.id)));

        // 2) Filter task comments
        this.taskComments.update(map => {
          const updated = { ...map };
          let changed = false;
          chunk.forEach(id => {
            if (id in updated) {
              delete updated[id];
              changed = true;
            }
          });
          return changed ? updated : map;
        });

        // 3) Filter status history
        this.taskStatusHistory.update(map => {
          const updated = { ...map };
          let changed = false;
          chunk.forEach(id => {
            if (id in updated) {
              delete updated[id];
              changed = true;
            }
          });
          return changed ? updated : map;
        });

        // 4) Delete chunk directly in Supabase
        if (this.supabaseService.isOnline() && this.supabaseService.isConfigured && this.supabaseService.supabase) {
          try {
            const { error } = await this.supabaseService.supabase
              .from('tasks')
              .delete()
              .in('id', chunk);
            if (error) {
              console.error('[TaskService] Batch delete failed in Supabase:', error.message);
            }
          } catch (e) {
            console.error('[TaskService] Batch delete exception:', e);
          }
        }

        const current = Math.min(i + chunkSize, total);
        const percentage = Math.round((current / total) * 100);
        this.progressService.update(progressId, percentage, {
          message: `Deleting item ${current} of ${total} (${percentage}%)`,
          currentStep: current,
          totalSteps: total
        });
        this.batchProgress.set({
          active: true,
          current,
          total,
          percentage,
          operation: 'delete',
          label: `Deleting selected tasks...`
        });

        if (i + chunkSize < idArray.length) {
          await new Promise(resolve => setTimeout(resolve, 0));
        }
      }

      // 5) Save to localStorage after batch delete completes
      this.saveToStorage();
      this.progressService.complete(progressId, `Batch deleted ${total} task${total > 1 ? 's' : ''}`);
    } catch (err) {
      this.progressService.fail(progressId, `Batch delete failed`);
      throw err;
    } finally {
      this.batchProgress.set(null);
    }
  }

  async batchUpdateTasks(ids: string[], updates: Partial<Task>): Promise<void> {
    if (!ids || ids.length === 0) return;

    const idSet = new Set(ids);
    const existingTasks = this.tasks().filter(t => idSet.has(t.id));
    if (existingTasks.length === 0) return;

    const total = existingTasks.length;
    const progressId = `batch-update-${Date.now()}`;
    this.progressService.start(progressId, 'batch', `Batch Update Tasks`, {
      message: `Updating ${total} task${total > 1 ? 's' : ''}...`,
      totalSteps: total
    });
    this.batchProgress.set({
      active: true,
      current: 0,
      total,
      percentage: 0,
      operation: 'update',
      label: `Updating ${total} task${total > 1 ? 's' : ''}...`
    });

    try {
      const currentUser = this.authService.user();
      const userId = currentUser?.id;
      const updaterName = userId || (currentUser?.email ? currentUser.email.split('@')[0] : 'User');
      const now = new Date().toISOString();

      const chunkSize = 50;
      const idArray = Array.from(idSet);

      for (let i = 0; i < idArray.length; i += chunkSize) {
        const chunk = idArray.slice(i, i + chunkSize);
        const chunkSet = new Set(chunk);

        // 1) Update matching tasks chunk
        this.tasks.update(list => list.map(t => {
          if (chunkSet.has(t.id)) {
            const newStatus = updates.status !== undefined ? updates.status : t.status;
            const targetCompleted = updates.status !== undefined
              ? (newStatus.toLowerCase() === 'done' || newStatus.toLowerCase() === 'completed')
              : (updates.completed !== undefined ? updates.completed : t.completed);

            const updated: any = {
              ...t,
              ...updates,
              status: newStatus,
              completed: targetCompleted,
              updated_at: now
            };

            if (updates.title !== undefined) {
              const cleanTitle = updates.title.trim();
              updated.title = cleanTitle.length > 0 ? cleanTitle : (t.title || 'Untitled Task');
            }

            if (updates.workflow_id !== undefined) {
              updated.workflow_id = this.validateWorkflowId(t.project_id, updates.workflow_id, newStatus);
            }

            return updated as Task;
          }
          return t;
        }));

        // 2) Record history entries for chunk
        const chunkTasks = existingTasks.filter(t => chunkSet.has(t.id));
        chunkTasks.forEach(existingTask => {
          if (updates.status && existingTask && updates.status.trim().toLowerCase() !== existingTask.status.trim().toLowerCase()) {
            this.recordStatusHistory({
              id: crypto.randomUUID(),
              task_id: existingTask.id,
              user_id: userId,
              from_status: existingTask.status,
              to_status: updates.status,
              action_type: 'status',
              details: `Moved status from "${existingTask.status}" to "${updates.status}"`,
              changed_by: updaterName,
              created_at: now
            });
          }

          if (updates.priority !== undefined && updates.priority !== existingTask.priority) {
            this.recordStatusHistory({
              id: crypto.randomUUID(),
              task_id: existingTask.id,
              user_id: userId,
              from_status: existingTask.status,
              to_status: existingTask.status,
              action_type: 'priority',
              details: `Changed priority to "${updates.priority.toUpperCase()}"`,
              changed_by: updaterName,
              created_at: now
            });
          }
        });

        // 3) Persist updates directly to Supabase for chunk
        for (const id of chunk) {
          const updatedTask = this.tasks().find(t => t.id === id);
          if (updatedTask) {
            const payloadFields: any = { ...updatedTask };
            if (!payloadFields.due_date) payloadFields.due_date = null;
            if (!payloadFields.workflow_id || !isValidUuid(payloadFields.workflow_id)) {
              payloadFields.workflow_id = null;
            }
            await this.persistUpdateTask(id, payloadFields);
          }
        }

        const current = Math.min(i + chunkSize, total);
        const percentage = Math.round((current / total) * 100);
        this.progressService.update(progressId, percentage, {
          message: `Updated item ${current} of ${total} (${percentage}%)`,
          currentStep: current,
          totalSteps: total
        });
        this.batchProgress.set({
          active: true,
          current,
          total,
          percentage,
          operation: 'update',
          label: `Updating selected tasks...`
        });

        if (i + chunkSize < idArray.length) {
          await new Promise(resolve => setTimeout(resolve, 0));
        }
      }

      this.saveToStorage();
      this.progressService.complete(progressId, `Batch updated ${total} task${total > 1 ? 's' : ''}`);
    } catch (err) {
      this.progressService.fail(progressId, `Batch update failed`);
      throw err;
    } finally {
      this.batchProgress.set(null);
    }
  }

  deleteTasksForProject(projectId: string) {
    if (!projectId) return;

    const projectTaskIds = new Set(
      this.tasks().filter(t => t.project_id === projectId).map(t => t.id)
    );

    // Filter tasks
    this.tasks.update(list => list.filter(t => t.project_id !== projectId));

    // Filter task comments & status history
    this.taskComments.update(map => {
      const updated = { ...map };
      projectTaskIds.forEach(tid => delete updated[tid]);
      return updated;
    });

    this.taskStatusHistory.update(map => {
      const updated = { ...map };
      projectTaskIds.forEach(tid => delete updated[tid]);
      return updated;
    });

    this.saveToStorage();

    if (this.supabaseService.isConfigured && this.supabaseService.supabase) {
      this.supabaseService.supabase
        .from('tasks')
        .delete()
        .eq('project_id', projectId)
        .then(({ error }) => {
          if (error) console.warn('[TaskService] Remote tasks deletion warning:', error.message);
        });
    }
  }

  // --- Task Comments / Notes ---

  async loadCommentsPaginated(
    taskId: string,
    page: number = 1,
    pageSize: number = 20,
    forceFetch: boolean = false
  ): Promise<PaginatedCommentsResult> {
    const from = (page - 1) * pageSize;
    const to = page * pageSize - 1;

    if (this.supabaseService.isOnline() && (forceFetch || this.supabaseService.isConfigured)) {
      try {
        const { data, error, count } = await this.supabaseService.supabase
          .from('task_comments')
          .select('*', { count: 'exact' })
          .eq('task_id', taskId)
          .order('created_at', { ascending: true })
          .range(from, to);

        if (!error && data) {
          const remoteComments = data as TaskComment[];
          const totalCount = count ?? remoteComments.length;

          this.taskComments.update(map => {
            const currentList = map[taskId] || [];
            const mergedMap = new Map<string, TaskComment>();
            currentList.forEach(c => mergedMap.set(c.id, c));
            remoteComments.forEach(c => mergedMap.set(c.id, c));
            const updatedList = Array.from(mergedMap.values())
              .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
            return { ...map, [taskId]: updatedList };
          });
          this.saveToStorage();

          return {
            comments: remoteComments,
            totalCount,
            page,
            pageSize,
            hasMore: (from + remoteComments.length) < totalCount
          };
        }
      } catch (e) {
        console.warn('[TaskService] Paginated comment fetch error:', e);
      }
    }

    const allLocal = this.taskComments()[taskId] || [];
    const totalCount = allLocal.length;
    const pageComments = allLocal.slice(from, from + pageSize);

    return {
      comments: pageComments,
      totalCount,
      page,
      pageSize,
      hasMore: (from + pageComments.length) < totalCount
    };
  }

  async loadCommentsForTask(taskId: string, forceFetch: boolean = false): Promise<TaskComment[]> {
    const res = await this.loadCommentsPaginated(taskId, 1, 1000, forceFetch);
    return res.comments;
  }

  private async fetchCommentsFromRemote(taskId: string): Promise<TaskComment[]> {
    const localComments = this.taskComments()[taskId] || [];

    try {
      const { data, error } = await this.supabaseService.supabase
        .from('task_comments')
        .select('*')
        .eq('task_id', taskId)
        .order('created_at', { ascending: true });

      if (!error && data) {
        const remoteComments = (data as TaskComment[])
          .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

        this.taskComments.update(map => ({
          ...map,
          [taskId]: remoteComments
        }));
        this.saveToStorage();
        return remoteComments;
      }
    } catch (e) {
      console.warn('Could not load comments from Supabase', e);
    }

    return localComments;
  }

  async addComment(taskId: string, content: string, authorName: string = 'User', attachments: string[] = []): Promise<TaskComment | null> {
    const cleanContent = (content || '').trim();
    const validAttachments = attachments && Array.isArray(attachments)
      ? attachments.filter(a => !!a && typeof a === 'string' && a.trim() !== '')
      : [];

    // Reject empty comments (no text and no attachments)
    if (!cleanContent && validAttachments.length === 0) {
      console.warn('[TaskService] Rejected empty comment (no text and no attachments).');
      return null;
    }

    // Enforce 10,000 character length limit
    const finalContent = cleanContent.length > 10000 ? cleanContent.slice(0, 10000) : cleanContent;

    const currentUser = this.authService.user();
    const displayName = authorName !== 'User' && authorName !== 'Self' ? authorName : (
      currentUser?.user_metadata?.['display_name'] ||
      currentUser?.user_metadata?.['full_name'] ||
      (currentUser?.email ? currentUser.email.split('@')[0] : 'User')
    );

    const newComm: TaskComment = {
      id: crypto.randomUUID(),
      task_id: taskId,
      user_id: currentUser?.id,
      author_name: displayName,
      content: finalContent,
      attachments: validAttachments.length > 0 ? validAttachments : undefined,
      created_at: new Date().toISOString()
    };

    const task = this.tasks().find(t => t.id === taskId);
    if (task) {
      this.projectService.logActivity(task.project_id, 'Comment Added', `Added comment on "${task.title}"`);
      const existingComments = this.taskComments()[taskId] || [];
      if (existingComments.length > 0) {
        this.pushNotificationService?.notifyCommentReply?.(task.title, displayName, finalContent);
      } else {
        this.pushNotificationService?.notifyCommentAdded?.(task.title, displayName, finalContent);
      }
      const mentions = extractMentions(finalContent);
      if (mentions.length > 0 && this.pushNotificationService?.notifyUserMentioned) {
        this.pushNotificationService.notifyUserMentioned(mentions, displayName, task.title, finalContent);
      }
      const currentUser = this.authService.user();
      const userId = currentUser?.id;
      this.recordStatusHistory({
        id: crypto.randomUUID(),
        task_id: taskId,
        user_id: userId,
        from_status: task.status,
        to_status: task.status,
        action_type: 'comment',
        details: attachments && attachments.length > 0
          ? `Added a comment with ${attachments.length} image attachment(s)`
          : `Added a comment`,
        changed_by: userId || displayName,
        created_at: newComm.created_at
      });
    }

    // Update signal state immediately
    this.taskComments.update(map => ({
      ...map,
      [taskId]: [...(map[taskId] || []), newComm]
    }));
    this.saveToStorage();

    // Direct Supabase upsert
    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured && isValidUuid(taskId)) {
      const payload: any = { ...newComm };
      if (currentUser?.id && !payload.user_id) {
        payload.user_id = currentUser.id;
      }
      try {
        const { error } = await this.supabaseService.supabase
          .from('task_comments')
          .upsert([payload]);
        if (error) {
          console.error('[TaskService] Direct comment insert failed:', error.message);
        }
      } catch (e) {
        console.error('[TaskService] Direct comment insert exception:', e);
      }
    }

    const parentTask = this.tasks().find(t => t.id === taskId);
    if (parentTask) {
      this.emitWebhookEvent(parentTask.project_id, 'comment.created', {
        task_id: taskId,
        comment: newComm
      });
      this.emitAutomationTrigger('comment_added', parentTask);
    }

    return newComm;
  }

  async updateComment(commentId: string, taskId: string, newContent: string): Promise<TaskComment | null> {
    const cleanContent = (newContent || '').trim();
    if (!cleanContent) {
      console.warn('[TaskService] Rejected empty comment update.');
      return null;
    }

    const list = this.taskComments()[taskId] || [];
    const targetComment = list.find(c => c.id === commentId);
    if (!targetComment) {
      console.warn(`[TaskService] Comment ${commentId} not found for task ${taskId}.`);
      return null;
    }

    const updatedAt = new Date().toISOString();
    const updatedComment: TaskComment = {
      ...targetComment,
      content: cleanContent.length > 10000 ? cleanContent.slice(0, 10000) : cleanContent,
      updated_at: updatedAt
    };

    try {
      this.taskComments.update(map => {
        const currentList = map[taskId] || [];
        const newList = currentList.map(c => c.id === commentId ? updatedComment : c);
        return { ...map, [taskId]: newList };
      });

      this.saveToStorage();
      if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
        const { error } = await this.supabaseService.supabase
          .from('task_comments')
          .update({ content: updatedComment.content, updated_at: updatedAt })
          .eq('id', commentId);
        if (error) {
          console.error('[TaskService] Failed to update comment in Supabase:', error.message);
        }
      }
      return updatedComment;
    } catch (e) {
      console.error('[TaskService] Failed to update comment:', e);
      return null;
    }
  }

  async deleteComment(commentId: string, taskId: string): Promise<void> {
    this.taskComments.update(map => {
      const list = map[taskId] || [];
      return {
        ...map,
        [taskId]: list.filter(c => c.id !== commentId)
      };
    });

    this.saveToStorage();
    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const { error } = await this.supabaseService.supabase
          .from('task_comments')
          .delete()
          .eq('id', commentId);
        if (error) {
          console.error('[TaskService] Failed to delete comment in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[TaskService] Exception deleting comment in Supabase:', e);
      }
    }
  }

  private stripMissingColumn(payload: any, error: any): boolean {
    if (!payload || !error) return false;
    const match = String(error.message || '').match(/Could not find the '([^']+)' column/i);
    if (match && match[1] && match[1] in payload) {
      delete payload[match[1]];
      return true;
    }
    return false;
  }

  private async persistCreateTask(payload: any): Promise<void> {
    if (!this.supabaseService.isOnline() || !this.supabaseService.isConfigured) return;
    const currentUser = this.authService.user();
    if (!currentUser?.id) return;

    const cleanPayload: any = { ...payload, user_id: currentUser.id };
    if (cleanPayload.workflow_id && !isValidUuid(cleanPayload.workflow_id)) {
      cleanPayload.workflow_id = null;
    }
    if (!cleanPayload.project_id || !isValidUuid(cleanPayload.project_id)) {
      console.warn('[TaskService] Skipping Supabase createTask: missing valid UUID project_id');
      return;
    }

    try {
      const sb = this.supabaseService.supabase;
      let { error } = await sb.from('tasks').upsert([cleanPayload]);

      if (error && error.code === 'PGRST204') {
        const optionalCols = ['reporter', 'severity', 'reproducibility', 'is_app_report', 'report_category', 'attachments', 'milestone_id', 'sprint_id', 'release_id', 'story_points', 'estimated_hours', 'remaining_hours', 'logged_hours', 'start_date', 'recurrence_rule', 'recurrence_interval', 'recurrence_unit', 'recurrence_end_date', 'custom_field_values', 'acceptance_criteria', 'git_links'];
        for (const col of optionalCols) delete cleanPayload[col];
        this.stripMissingColumn(cleanPayload, error);
        let retry = await sb.from('tasks').upsert([cleanPayload]);
        let retryCount = 0;
        while (retry.error && retry.error.code === 'PGRST204' && retryCount < 5) {
          if (!this.stripMissingColumn(cleanPayload, retry.error)) break;
          retry = await sb.from('tasks').upsert([cleanPayload]);
          retryCount++;
        }
        error = retry.error;
      }

      if (error && (error.code === '23503' || String(error.message).includes('foreign key constraint'))) {
        if (cleanPayload.workflow_id) cleanPayload.workflow_id = null;
        const fkRetry = await sb.from('tasks').upsert([cleanPayload]);
        error = fkRetry.error;
      }

      if (error) {
        console.error('[TaskService] Failed to create task in Supabase:', error.message);
        const taskObj = this.tasks().find(t => t.id === cleanPayload.id);
        const entityKey = taskObj ? getTaskKey(taskObj, this.projectService.projects(), this.tasks()) : (cleanPayload.id?.slice(0, 8) || 'TASK');
        this.injector?.get(ErrorMonitorService, null)?.captureSyncFailure?.(
          entityKey,
          'CREATE_TASK',
          error.message || 'Failed to create task',
          `Code: ${error.code || 'UNKNOWN'}\nDetails: ${error.details || error.hint || 'None'}`,
          async () => {
            await this.persistCreateTask(payload);
            return true;
          }
        );
      }
    } catch (e: any) {
      console.error('[TaskService] Exception creating task in Supabase:', e);
      this.injector?.get(ErrorMonitorService, null)?.captureSyncFailure?.(
        cleanPayload.id?.slice(0, 8) || 'TASK',
        'CREATE_TASK',
        e?.message || 'Exception creating task',
        e?.stack,
        async () => {
          await this.persistCreateTask(payload);
          return true;
        }
      );
    }
  }

  private async persistUpdateTask(id: string, payloadFields: any): Promise<void> {
    if (!this.supabaseService.isOnline() || !this.supabaseService.isConfigured) return;
    const currentUser = this.authService.user();
    if (!currentUser?.id) return;

    const { id: _id, project_id: _pid, ...updates } = payloadFields;
    const cleanUpdates: any = { ...updates, user_id: currentUser.id };
    if ('workflow_id' in cleanUpdates && cleanUpdates.workflow_id && !isValidUuid(cleanUpdates.workflow_id)) {
      cleanUpdates.workflow_id = null;
    }
    if ('due_date' in cleanUpdates && (!cleanUpdates.due_date || (typeof cleanUpdates.due_date === 'string' && cleanUpdates.due_date.trim() === ''))) {
      cleanUpdates.due_date = null;
    }

    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const sb = this.supabaseService.supabase;
      let { error } = await sb.from('tasks').update(cleanUpdates).eq('id', id);

      if (error && error.code === 'PGRST204') {
        delete cleanUpdates.is_app_report;
        delete cleanUpdates.report_category;
        delete cleanUpdates.attachments;
        delete cleanUpdates.milestone_id;
        delete cleanUpdates.sprint_id;
        delete cleanUpdates.story_points;
        delete cleanUpdates.estimated_hours;
        delete cleanUpdates.remaining_hours;
        delete cleanUpdates.logged_hours;
        delete cleanUpdates.start_date;
        delete cleanUpdates.recurrence_rule;
        delete cleanUpdates.recurrence_interval;
        delete cleanUpdates.recurrence_unit;
        delete cleanUpdates.recurrence_end_date;
        delete cleanUpdates.custom_field_values;
        delete cleanUpdates.acceptance_criteria;
        delete cleanUpdates.git_links;
        delete cleanUpdates.release_id;
        this.stripMissingColumn(cleanUpdates, error);
        let retry = await sb.from('tasks').update(cleanUpdates).eq('id', id);
        let retryCount = 0;
        while (retry.error && retry.error.code === 'PGRST204' && retryCount < 5) {
          if (!this.stripMissingColumn(cleanUpdates, retry.error)) break;
          retry = await sb.from('tasks').update(cleanUpdates).eq('id', id);
          retryCount++;
        }
        error = retry.error;
      }

      if (error && (error.code === '23503' || String(error.message).includes('foreign key constraint'))) {
        if (cleanUpdates.workflow_id) cleanUpdates.workflow_id = null;
        const fkRetry = await sb.from('tasks').update(cleanUpdates).eq('id', id);
        error = fkRetry.error;
      }

      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
      this.injector?.get(ErrorMonitorService, null)?.recordPerformance?.('API:UPDATE_TASK', elapsed, 1000);

      if (error) {
        console.error('[TaskService] Failed to update task in Supabase:', error.message);
        const taskObj = this.tasks().find(t => t.id === id);
        const entityKey = taskObj ? getTaskKey(taskObj, this.projectService.projects(), this.tasks()) : id.slice(0, 8);
        this.injector?.get(ErrorMonitorService, null)?.captureSyncFailure?.(
          entityKey,
          'UPDATE_TASK',
          error.message || 'Failed to update task',
          `Code: ${error.code || 'UNKNOWN'}\nDetails: ${error.details || error.hint || 'None'}`,
          async () => {
            await this.persistUpdateTask(id, payloadFields);
            return true;
          }
        );
      }
    } catch (e: any) {
      console.error('[TaskService] Exception updating task in Supabase:', e);
      const taskObj = this.tasks().find(t => t.id === id);
      const entityKey = taskObj ? getTaskKey(taskObj, this.projectService.projects(), this.tasks()) : id.slice(0, 8);
      this.injector?.get(ErrorMonitorService, null)?.captureSyncFailure?.(
        entityKey,
        'UPDATE_TASK',
        e?.message || 'Exception updating task',
        e?.stack,
        async () => {
          await this.persistUpdateTask(id, payloadFields);
          return true;
        }
      );
    }
  }

  private async persistStatusHistory(entry: TaskStatusHistory): Promise<void> {
    if (!this.supabaseService.isOnline() || !this.supabaseService.isConfigured) return;
    const currentUser = this.authService.user();
    if (!currentUser?.id || !isValidUuid(entry.task_id)) return;

    const cleanPayload: any = { ...entry, user_id: currentUser.id };
    try {
      const sb = this.supabaseService.supabase;
      let { error } = await sb.from('task_status_history').upsert([cleanPayload]);

      if (error && error.code === 'PGRST204') {
        const optionalCols = ['action_type', 'details', 'changed_by'];
        for (const col of optionalCols) delete cleanPayload[col];
        this.stripMissingColumn(cleanPayload, error);
        let retry = await sb.from('task_status_history').upsert([cleanPayload]);
        let retryCount = 0;
        while (retry.error && retry.error.code === 'PGRST204' && retryCount < 5) {
          if (!this.stripMissingColumn(cleanPayload, retry.error)) break;
          retry = await sb.from('task_status_history').upsert([cleanPayload]);
          retryCount++;
        }
        error = retry.error;
      }

      if (error) {
        console.warn('[TaskService] Failed to save status history in Supabase:', error.message);
      }
    } catch (e) {
      console.warn('[TaskService] Exception saving status history in Supabase:', e);
    }
  }

  resetState() {
    const currentUser = this.authService.user();
    if (currentUser?.id) {
      localStorage.removeItem(`bilo_tasks_data_${currentUser.id}`);
    }
    localStorage.removeItem('bilo_tasks_data');
    this.tasks.set([]);
    this.trashedTasks.set([]);
    this.taskComments.set({});
    this.taskStatusHistory.set({});
    this.taskDependencies.set([]);
  }

  // --- Task Dependencies ---

  async loadTaskDependenciesFromSupabase(): Promise<void> {
    if (!this.supabaseService.isOnline() || !this.supabaseService.isConfigured) return;
    try {
      const { data, error } = await this.supabaseService.supabase
        .from('task_dependencies')
        .select('*');
      if (!error && Array.isArray(data)) {
        this.taskDependencies.set(data as TaskDependency[]);
      }
    } catch (e) {
      console.warn('[TaskService] Could not load task dependencies:', e);
    }
  }

  async addTaskDependency(
    sourceTaskId: string,
    targetTaskId: string,
    relationType: TaskRelationType
  ): Promise<TaskDependency | null> {
    if (!sourceTaskId || !targetTaskId || sourceTaskId === targetTaskId) return null;

    const existing = this.taskDependencies().find(
      d =>
        d.source_task_id === sourceTaskId &&
        d.target_task_id === targetTaskId &&
        d.relation_type === relationType
    );
    if (existing) return existing;

    const sourceTask = this.tasks().find(t => t.id === sourceTaskId);
    const projectId = sourceTask?.project_id || this.projectService.activeProject()?.id || '';
    const currentUser = this.authService.user();

    const newDep: TaskDependency = {
      id: crypto.randomUUID(),
      project_id: projectId,
      source_task_id: sourceTaskId,
      target_task_id: targetTaskId,
      relation_type: relationType,
      user_id: currentUser?.id,
      created_at: new Date().toISOString()
    };

    this.taskDependencies.update(list => [...list, newDep]);
    this.saveToStorage();

    const targetTaskForLog = this.tasks().find(t => t.id === targetTaskId);
    if (sourceTask && targetTaskForLog) {
      this.recordStatusHistory({
        id: crypto.randomUUID(),
        task_id: sourceTaskId,
        user_id: currentUser?.id,
        from_status: sourceTask.status,
        to_status: sourceTask.status,
        action_type: 'dependency',
        details: `Linked dependency (${relationType.replace('_', ' ')}): "${targetTaskForLog.title}"`,
        changed_by: currentUser?.id || 'User',
        created_at: new Date().toISOString()
      });
    }

    if (relationType === 'blocks' || relationType === 'blocked_by' || relationType === 'depends_on') {
      const targetTask = this.tasks().find(t => t.id === targetTaskId);
      if (sourceTask && targetTask) {
        const blockedTitle = relationType === 'blocks' ? targetTask.title : sourceTask.title;
        const blockerTitle = relationType === 'blocks' ? sourceTask.title : targetTask.title;
        this.pushNotificationService?.notifyTaskBlocked?.(blockedTitle, blockerTitle);
      }
    }

    if (
      this.supabaseService.isOnline() &&
      this.supabaseService.isConfigured &&
      isValidUuid(projectId) &&
      isValidUuid(sourceTaskId) &&
      isValidUuid(targetTaskId)
    ) {
      try {
        const { error } = await this.supabaseService.supabase
          .from('task_dependencies')
          .upsert([newDep]);
        if (error) {
          console.error('[TaskService] Failed to save task dependency:', error.message);
        }
      } catch (e) {
        console.error('[TaskService] Exception saving task dependency:', e);
      }
    }

    return newDep;
  }

  async removeTaskDependency(dependencyId: string): Promise<boolean> {
    if (!dependencyId) return false;
    this.taskDependencies.update(list => list.filter(d => d.id !== dependencyId));
    this.saveToStorage();

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const { error } = await this.supabaseService.supabase
          .from('task_dependencies')
          .delete()
          .eq('id', dependencyId);
        if (error) {
          console.error('[TaskService] Failed to delete task dependency:', error.message);
        }
      } catch (e) {
        console.error('[TaskService] Exception deleting task dependency:', e);
      }
    }

    return true;
  }

  getDependenciesForTask(taskId: string): Array<{
    dependencyId: string;
    relationType: TaskRelationType | 'duplicated_by';
    label: string;
    relatedTask: Task;
    isBlocking: boolean;
  }> {
    if (!taskId) return [];
    const allTasks = this.tasks();
    const taskMap = new Map(allTasks.map(t => [t.id, t]));
    const results: Array<{
      dependencyId: string;
      relationType: TaskRelationType | 'duplicated_by';
      label: string;
      relatedTask: Task;
      isBlocking: boolean;
    }> = [];

    const directLabels: Record<TaskRelationType, string> = {
      blocks: 'Blocks',
      blocked_by: 'Blocked by',
      depends_on: 'Depends on',
      related_to: 'Related to',
      duplicate_of: 'Duplicate of'
    };

    for (const dep of this.taskDependencies()) {
      if (dep.source_task_id === taskId) {
        const target = taskMap.get(dep.target_task_id);
        if (!target) continue;
        const isDone = target.completed || target.status.toLowerCase() === 'done';
        results.push({
          dependencyId: dep.id,
          relationType: dep.relation_type,
          label: directLabels[dep.relation_type],
          relatedTask: target,
          isBlocking: (dep.relation_type === 'blocked_by' || dep.relation_type === 'depends_on') && !isDone
        });
      } else if (dep.target_task_id === taskId) {
        const source = taskMap.get(dep.source_task_id);
        if (!source) continue;
        const isDone = source.completed || source.status.toLowerCase() === 'done';
        let invType: TaskRelationType | 'duplicated_by' = 'related_to';
        let invLabel = 'Related to';
        let isBlocking = false;

        if (dep.relation_type === 'blocks') {
          invType = 'blocked_by';
          invLabel = 'Blocked by';
          isBlocking = !isDone;
        } else if (dep.relation_type === 'blocked_by' || dep.relation_type === 'depends_on') {
          invType = 'blocks';
          invLabel = 'Blocks';
        } else if (dep.relation_type === 'duplicate_of') {
          invType = 'duplicated_by';
          invLabel = 'Duplicated by';
        }

        results.push({
          dependencyId: dep.id,
          relationType: invType,
          label: invLabel,
          relatedTask: source,
          isBlocking
        });
      }
    }

    return results;
  }

  isTaskBlocked(taskId: string): boolean {
    return this.getDependenciesForTask(taskId).some(d => d.isBlocking);
  }

  async logTaskHours(taskId: string, hoursToAdd: number): Promise<Task | null> {
    if (!taskId || !hoursToAdd || hoursToAdd <= 0) return null;
    const task = this.tasks().find(t => t.id === taskId);
    if (!task) return null;

    const currentLogged = Number(task.logged_hours || 0);
    const nextLogged = Math.round((currentLogged + hoursToAdd) * 100) / 100;

    const baseRemaining =
      task.remaining_hours !== undefined && task.remaining_hours !== null
        ? Number(task.remaining_hours)
        : Math.max(0, Number(task.estimated_hours || 0) - currentLogged);
    const nextRemaining = Math.max(0, Math.round((baseRemaining - hoursToAdd) * 100) / 100);

    return await this.updateTask(taskId, {
      logged_hours: nextLogged,
      remaining_hours: nextRemaining
    });
  }

  async processGitWorkflowEvent(event: GitWorkflowEvent): Promise<Task | null> {
    const searchText = [event.branch, event.prTitle, event.commitMessage].filter(Boolean).join(' ');
    const keys = extractTaskKeysFromGitRef(searchText);
    if (keys.length === 0) return null;

    const allTasks = this.tasks();
    const allProjects = this.projectService.projects();
    const matchedTask = allTasks.find(t => {
      const tk = getTaskKey(t, allProjects, allTasks).toUpperCase();
      return keys.includes(tk);
    });
    if (!matchedTask) return null;

    const nextGitLinks = { ...(matchedTask.git_links || {}) };
    if (event.branch) nextGitLinks.branch = event.branch;
    if (event.prNumber) nextGitLinks.pr_number = event.prNumber;
    if (event.commitSha) nextGitLinks.commit_sha = event.commitSha;

    const updates: Partial<Task> = { git_links: nextGitLinks };

    if (event.type === 'pr_opened') {
      nextGitLinks.pr_status = 'open';
    } else if (event.type === 'pr_approved') {
      nextGitLinks.pr_status = 'approved';
    } else if (event.type === 'pr_merged') {
      nextGitLinks.pr_status = 'merged';
      if (event.autoMoveToDone !== false) {
        updates.status = 'Done';
        updates.completed = true;
      }
    }

    return await this.updateTask(matchedTask.id, updates);
  }
}
