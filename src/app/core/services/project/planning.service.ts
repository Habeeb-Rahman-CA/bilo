import { Injectable, signal, Injector } from '@angular/core';
import { SupabaseService } from '../auth/supabase.service';
import { AuthService } from '../auth/auth.service';
import { ProjectService } from './project.service';
import { TaskService } from './task.service';
import { PushNotificationService } from '../platform/push-notification.service';
import {
  ProjectGoal,
  GoalObjective,
  ProjectMilestone,
  ProjectSprint,
  ProjectRelease,
  GoalStatus,
  MilestoneStatus,
  SprintStatus,
  ReleaseStatus,
  Task
} from '../../models/project.model';
import { isValidUuid } from '../../utils/ui/uuid.util';

export interface MilestoneProgress {
  completed: number;
  total: number;
  percent: number;
}

export interface SprintProgress {
  total: number;
  completed: number;
  remaining: number;
  percent: number;
}

export interface GoalProgress {
  completedMilestones: number;
  totalMilestones: number;
  completedTasks: number;
  totalTasks: number;
  percent: number;
}

@Injectable({
  providedIn: 'root'
})
export class PlanningService {
  goals = signal<ProjectGoal[]>([]);
  milestones = signal<ProjectMilestone[]>([]);
  sprints = signal<ProjectSprint[]>([]);
  releases = signal<ProjectRelease[]>([]);
  loading = signal<boolean>(false);

  constructor(
    private supabaseService: SupabaseService,
    private authService: AuthService,
    private projectService: ProjectService,
    private injector?: Injector
  ) {
    this.loadFromStorage();
    this.loadFromSupabase();
  }

  private getStorageKey(userId: string): string {
    return `bilo_planning_data_${userId}`;
  }

  loadFromStorage() {
    if (typeof localStorage === 'undefined') return;
    const currentUser = this.authService.user();
    if (!currentUser?.id) {
      this.goals.set([]);
      this.milestones.set([]);
      this.sprints.set([]);
      this.releases.set([]);
      return;
    }

    const raw = localStorage.getItem(this.getStorageKey(currentUser.id));
    if (!raw) return;

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.goals)) {
        this.goals.set(parsed.goals);
      }
      if (Array.isArray(parsed.milestones)) {
        this.milestones.set(parsed.milestones);
      }
      if (Array.isArray(parsed.sprints)) {
        this.sprints.set(parsed.sprints);
      }
      if (Array.isArray(parsed.releases)) {
        this.releases.set(parsed.releases);
      }
    } catch (e) {
      console.warn('[PlanningService] Failed to parse local planning cache:', e);
    }
  }

  private saveToStorage() {
    if (typeof localStorage === 'undefined') return;
    const currentUser = this.authService.user();
    if (!currentUser?.id) return;

    try {
      localStorage.setItem(
        this.getStorageKey(currentUser.id),
        JSON.stringify({
          goals: this.goals(),
          milestones: this.milestones(),
          sprints: this.sprints(),
          releases: this.releases()
        })
      );
    } catch (e) {
      console.warn('[PlanningService] Failed to save planning cache:', e);
    }
  }

  async loadFromSupabase(): Promise<void> {
    if (!this.supabaseService.isOnline() || !this.supabaseService.isConfigured) return;
    const currentUser = this.authService.user();
    if (!currentUser?.id) {
      this.goals.set([]);
      this.milestones.set([]);
      this.sprints.set([]);
      this.releases.set([]);
      return;
    }

    this.loading.set(true);
    try {
      const sb = this.supabaseService.supabase;
      const [goalsRes, milestonesRes, sprintsRes, releasesRes] = await Promise.all([
        sb.from('project_goals').select('*').order('position', { ascending: true }),
        sb.from('project_milestones').select('*').order('position', { ascending: true }),
        sb.from('project_sprints').select('*').order('created_at', { ascending: false }),
        sb.from('project_releases').select('*').order('created_at', { ascending: false })
      ]);

      if (!goalsRes.error && Array.isArray(goalsRes.data)) {
        this.goals.set(goalsRes.data as ProjectGoal[]);
      } else if (goalsRes.error) {
        console.warn('[PlanningService] Could not fetch project_goals:', goalsRes.error.message);
      }

      if (!milestonesRes.error && Array.isArray(milestonesRes.data)) {
        this.milestones.set(milestonesRes.data as ProjectMilestone[]);
      } else if (milestonesRes.error) {
        console.warn('[PlanningService] Could not fetch project_milestones:', milestonesRes.error.message);
      }

      if (!sprintsRes.error && Array.isArray(sprintsRes.data)) {
        this.sprints.set(sprintsRes.data as ProjectSprint[]);
        try {
          this.injector?.get(PushNotificationService)?.checkScheduledDeadlines?.([], this.sprints());
        } catch {}
      } else if (sprintsRes.error) {
        console.warn('[PlanningService] Could not fetch project_sprints:', sprintsRes.error.message);
      }

      if (!releasesRes.error && Array.isArray(releasesRes.data)) {
        this.releases.set(releasesRes.data as ProjectRelease[]);
      } else if (releasesRes.error) {
        console.warn('[PlanningService] Could not fetch project_releases:', releasesRes.error.message);
      }

      this.saveToStorage();
    } catch (e) {
      console.warn('[PlanningService] Error loading planning data from Supabase:', e);
    } finally {
      this.loading.set(false);
    }
  }

  // --- Goals CRUD ---

  async createGoal(data: Partial<ProjectGoal>): Promise<ProjectGoal> {
    const currentUser = this.authService.user();
    const projectId =
      data.project_id ||
      this.projectService.activeProject()?.id ||
      this.projectService.projects()[0]?.id ||
      '';

    const existing = this.getGoalsForProject(projectId);
    const maxPos = existing.reduce((max, g) => Math.max(max, g.position ?? 0), -1);
    const now = new Date().toISOString();

    const newGoal: ProjectGoal = {
      id: crypto.randomUUID(),
      project_id: projectId,
      user_id: currentUser?.id,
      title: (data.title || '').trim() || 'Untitled Goal',
      description: (data.description || '').trim(),
      status: (data.status as GoalStatus) || 'planned',
      color: data.color || '#06b6d4',
      target_date: data.target_date || undefined,
      objectives: Array.isArray(data.objectives) ? data.objectives.map(o => ({ ...o })) : [],
      position: typeof data.position === 'number' ? data.position : maxPos + 1,
      created_at: now,
      updated_at: now
    };

    this.goals.update(list => [...list, newGoal]);
    this.saveToStorage();
    this.projectService.logActivity(projectId, 'Goal Created', `Created goal "${newGoal.title}"`);

    if (currentUser?.id && this.supabaseService.isOnline() && this.supabaseService.isConfigured && isValidUuid(projectId)) {
      try {
        const payload: any = {
          ...newGoal,
          target_date: newGoal.target_date && newGoal.target_date.trim() !== '' ? newGoal.target_date : null,
          objectives: newGoal.objectives || []
        };
        let { error } = await this.supabaseService.supabase
          .from('project_goals')
          .upsert([payload]);
        if (error && error.code === 'PGRST204') {
          delete payload.objectives;
          const retry = await this.supabaseService.supabase
            .from('project_goals')
            .upsert([payload]);
          error = retry.error;
        }
        if (error) {
          console.error('[PlanningService] Failed to create goal in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[PlanningService] Exception creating goal in Supabase:', e);
      }
    }

    return newGoal;
  }

  async updateGoal(id: string, updates: Partial<ProjectGoal>): Promise<ProjectGoal | null> {
    const existing = this.goals().find(g => g.id === id);
    if (!existing) return null;

    const cleanTitle = updates.title !== undefined ? updates.title.trim() : existing.title;
    const updated: ProjectGoal = {
      ...existing,
      ...updates,
      title: cleanTitle || existing.title,
      updated_at: new Date().toISOString()
    };

    this.goals.update(list => list.map(g => (g.id === id ? updated : g)));
    this.saveToStorage();

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const payload: any = {
          title: updated.title,
          description: updated.description,
          status: updated.status,
          color: updated.color,
          target_date: updated.target_date && updated.target_date.trim() !== '' ? updated.target_date : null,
          objectives: updated.objectives || [],
          position: updated.position,
          updated_at: updated.updated_at
        };
        let { error } = await this.supabaseService.supabase
          .from('project_goals')
          .update(payload)
          .eq('id', id);
        if (error && error.code === 'PGRST204') {
          delete payload.objectives;
          const retry = await this.supabaseService.supabase
            .from('project_goals')
            .update(payload)
            .eq('id', id);
          error = retry.error;
        }
        if (error) {
          console.error('[PlanningService] Failed to update goal in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[PlanningService] Exception updating goal in Supabase:', e);
      }
    }

    return updated;
  }

  async deleteGoal(id: string): Promise<boolean> {
    const existing = this.goals().find(g => g.id === id);
    if (!existing) return false;

    this.goals.update(list => list.filter(g => g.id !== id));
    // Unlink any milestones pointing to this goal
    this.milestones.update(list =>
      list.map(m => (m.goal_id === id ? { ...m, goal_id: undefined } : m))
    );
    this.saveToStorage();
    this.projectService.logActivity(existing.project_id, 'Goal Deleted', `Deleted goal "${existing.title}"`);

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const { error } = await this.supabaseService.supabase
          .from('project_goals')
          .delete()
          .eq('id', id);
        if (error) {
          console.error('[PlanningService] Failed to delete goal in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[PlanningService] Exception deleting goal in Supabase:', e);
      }
    }

    return true;
  }

  // --- Milestones CRUD ---

  async createMilestone(data: Partial<ProjectMilestone>): Promise<ProjectMilestone> {
    const currentUser = this.authService.user();
    const projectId =
      data.project_id ||
      this.projectService.activeProject()?.id ||
      this.projectService.projects()[0]?.id ||
      '';

    const existing = this.getMilestonesForProject(projectId);
    const maxPos = existing.reduce((max, m) => Math.max(max, m.position ?? 0), -1);
    const now = new Date().toISOString();

    const newMilestone: ProjectMilestone = {
      id: crypto.randomUUID(),
      project_id: projectId,
      goal_id: data.goal_id || undefined,
      user_id: currentUser?.id,
      title: (data.title || '').trim() || 'Untitled Milestone',
      description: (data.description || '').trim(),
      status: (data.status as MilestoneStatus) || 'planned',
      color: data.color || '#8b5cf6',
      owner: (data.owner || '').trim() || undefined,
      start_date: data.start_date || undefined,
      target_date: data.target_date || undefined,
      position: typeof data.position === 'number' ? data.position : maxPos + 1,
      created_at: now,
      updated_at: now
    };

    this.milestones.update(list => [...list, newMilestone]);
    this.saveToStorage();
    this.projectService.logActivity(projectId, 'Milestone Created', `Created milestone "${newMilestone.title}"`);

    if (currentUser?.id && this.supabaseService.isOnline() && this.supabaseService.isConfigured && isValidUuid(projectId)) {
      try {
        const payload: any = {
          ...newMilestone,
          goal_id: newMilestone.goal_id && isValidUuid(newMilestone.goal_id) ? newMilestone.goal_id : null,
          owner: newMilestone.owner || null,
          start_date: newMilestone.start_date && newMilestone.start_date.trim() !== '' ? newMilestone.start_date : null,
          target_date: newMilestone.target_date && newMilestone.target_date.trim() !== '' ? newMilestone.target_date : null
        };
        let { error } = await this.supabaseService.supabase
          .from('project_milestones')
          .upsert([payload]);
        if (error && error.code === 'PGRST204') {
          delete payload.owner;
          const retry = await this.supabaseService.supabase
            .from('project_milestones')
            .upsert([payload]);
          error = retry.error;
        }
        if (error) {
          console.error('[PlanningService] Failed to create milestone in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[PlanningService] Exception creating milestone in Supabase:', e);
      }
    }

    return newMilestone;
  }

  async updateMilestone(id: string, updates: Partial<ProjectMilestone>): Promise<ProjectMilestone | null> {
    const existing = this.milestones().find(m => m.id === id);
    if (!existing) return null;

    const cleanTitle = updates.title !== undefined ? updates.title.trim() : existing.title;
    const updated: ProjectMilestone = {
      ...existing,
      ...updates,
      title: cleanTitle || existing.title,
      goal_id: updates.goal_id !== undefined ? (updates.goal_id || undefined) : existing.goal_id,
      owner: updates.owner !== undefined ? ((updates.owner || '').trim() || undefined) : existing.owner,
      updated_at: new Date().toISOString()
    };

    this.milestones.update(list => list.map(m => (m.id === id ? updated : m)));
    this.saveToStorage();

    if (existing.status !== 'completed' && updated.status === 'completed') {
      try {
        this.injector?.get(PushNotificationService)?.notifyMilestoneCompleted?.(updated.title);
      } catch {}
    }

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const payload: any = {
          goal_id: updated.goal_id && isValidUuid(updated.goal_id) ? updated.goal_id : null,
          title: updated.title,
          description: updated.description,
          status: updated.status,
          color: updated.color,
          owner: updated.owner || null,
          start_date: updated.start_date && updated.start_date.trim() !== '' ? updated.start_date : null,
          target_date: updated.target_date && updated.target_date.trim() !== '' ? updated.target_date : null,
          position: updated.position,
          updated_at: updated.updated_at
        };
        let { error } = await this.supabaseService.supabase
          .from('project_milestones')
          .update(payload)
          .eq('id', id);
        if (error && error.code === 'PGRST204') {
          delete payload.owner;
          const retry = await this.supabaseService.supabase
            .from('project_milestones')
            .update(payload)
            .eq('id', id);
          error = retry.error;
        }
        if (error) {
          console.error('[PlanningService] Failed to update milestone in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[PlanningService] Exception updating milestone in Supabase:', e);
      }
    }

    return updated;
  }

  async deleteMilestone(id: string): Promise<boolean> {
    const existing = this.milestones().find(m => m.id === id);
    if (!existing) return false;

    this.milestones.update(list => list.filter(m => m.id !== id));
    this.saveToStorage();
    this.projectService.logActivity(existing.project_id, 'Milestone Deleted', `Deleted milestone "${existing.title}"`);

    // Unlink tasks pointing to this milestone in memory
    try {
      const taskService = this.injector?.get(TaskService);
      if (taskService) {
        const linked = taskService.tasks().filter(t => t.milestone_id === id);
        for (const t of linked) {
          await taskService.updateTask(t.id, { milestone_id: undefined });
        }
      }
    } catch (e) {
      console.warn('[PlanningService] Could not unlink tasks from deleted milestone:', e);
    }

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const { error } = await this.supabaseService.supabase
          .from('project_milestones')
          .delete()
          .eq('id', id);
        if (error) {
          console.error('[PlanningService] Failed to delete milestone in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[PlanningService] Exception deleting milestone in Supabase:', e);
      }
    }

    return true;
  }

  // --- Queries & Rollup Metrics ---

  getGoalsForProject(projectId?: string | null): ProjectGoal[] {
    if (!projectId) return [];
    return this.goals()
      .filter(g => g.project_id === projectId)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }

  getMilestonesForProject(projectId?: string | null): ProjectMilestone[] {
    if (!projectId) return [];
    return this.milestones()
      .filter(m => m.project_id === projectId)
      .sort((a, b) => {
        const aDate = a.start_date || a.target_date || '';
        const bDate = b.start_date || b.target_date || '';
        if (aDate && bDate && aDate !== bDate) return aDate.localeCompare(bDate);
        return (a.position ?? 0) - (b.position ?? 0);
      });
  }

  getMilestonesForGoal(goalId: string): ProjectMilestone[] {
    return this.milestones()
      .filter(m => m.goal_id === goalId)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }

  getUnlinkedMilestonesForProject(projectId?: string | null): ProjectMilestone[] {
    if (!projectId) return [];
    return this.getMilestonesForProject(projectId).filter(m => !m.goal_id);
  }

  getMilestoneById(milestoneId?: string | null): ProjectMilestone | undefined {
    if (!milestoneId) return undefined;
    return this.milestones().find(m => m.id === milestoneId);
  }

  getGoalById(goalId?: string | null): ProjectGoal | undefined {
    if (!goalId) return undefined;
    return this.goals().find(g => g.id === goalId);
  }

  private getAllTasks(): Task[] {
    try {
      const taskService = this.injector?.get(TaskService);
      return taskService ? taskService.tasks() : [];
    } catch {
      return [];
    }
  }

  getTasksForMilestone(milestoneId: string, tasksOverride?: Task[]): Task[] {
    const allTasks = tasksOverride ?? this.getAllTasks();
    const direct = allTasks.filter(t => t.milestone_id === milestoneId);

    const resultMap = new Map<string, Task>();
    const queue: string[] = [];
    direct.forEach(t => {
      resultMap.set(t.id, t);
      queue.push(t.id);
    });

    // Recursively include child stories and subtasks of linked epics/stories
    while (queue.length > 0) {
      const parentId = queue.shift()!;
      for (const t of allTasks) {
        if (t.parent_id === parentId && !resultMap.has(t.id)) {
          resultMap.set(t.id, t);
          queue.push(t.id);
        }
      }
    }

    return Array.from(resultMap.values());
  }

  getMilestoneProgress(milestoneId: string, tasksOverride?: Task[]): MilestoneProgress {
    const linked = this.getTasksForMilestone(milestoneId, tasksOverride);
    const total = linked.length;
    if (total === 0) {
      const ms = this.getMilestoneById(milestoneId);
      return {
        completed: 0,
        total: 0,
        percent: ms?.status === 'completed' ? 100 : 0
      };
    }
    const completed = linked.filter(t => t.completed || t.status.toLowerCase() === 'done').length;
    return {
      completed,
      total,
      percent: Math.round((completed / total) * 100)
    };
  }

  async addGoalObjective(goalId: string, title: string, targetValue?: number, unit?: string): Promise<GoalObjective | null> {
    const goal = this.getGoalById(goalId);
    const clean = (title || '').trim();
    if (!goal || !clean) return null;
    const obj: GoalObjective = {
      id: crypto.randomUUID(),
      title: clean,
      current_value: targetValue !== undefined ? 0 : undefined,
      target_value: targetValue,
      unit: unit?.trim() || undefined,
      completed: false
    };
    const next = [...(goal.objectives || []), obj];
    await this.updateGoal(goalId, { objectives: next });
    return obj;
  }

  async toggleGoalObjective(goalId: string, objectiveId: string): Promise<void> {
    const goal = this.getGoalById(goalId);
    if (!goal) return;
    const next = (goal.objectives || []).map(o =>
      o.id === objectiveId
        ? {
            ...o,
            completed: !o.completed,
            current_value: !o.completed && o.target_value !== undefined ? o.target_value : o.current_value
          }
        : o
    );
    await this.updateGoal(goalId, { objectives: next });
  }

  async removeGoalObjective(goalId: string, objectiveId: string): Promise<void> {
    const goal = this.getGoalById(goalId);
    if (!goal) return;
    const next = (goal.objectives || []).filter(o => o.id !== objectiveId);
    await this.updateGoal(goalId, { objectives: next });
  }

  getGoalProgress(goalId: string, tasksOverride?: Task[]): GoalProgress {
    const goal = this.getGoalById(goalId);
    const objectives = goal?.objectives || [];
    const linkedMilestones = this.getMilestonesForGoal(goalId);
    const totalMilestones = linkedMilestones.length;
    const completedMilestones = linkedMilestones.filter(m => m.status === 'completed').length;

    const uniqueTaskMap = new Map<string, Task>();
    linkedMilestones.forEach(m => {
      this.getTasksForMilestone(m.id, tasksOverride).forEach(t => uniqueTaskMap.set(t.id, t));
    });

    const allTasks = Array.from(uniqueTaskMap.values());
    const totalTasks = allTasks.length;
    const completedTasks = allTasks.filter(t => t.completed || t.status.toLowerCase() === 'done').length;

    let percent = 0;
    if (objectives.length > 0) {
      const objRatioSum = objectives.reduce((sum, obj) => {
        if (obj.completed) return sum + 1;
        if (obj.target_value && obj.target_value > 0) {
          return sum + Math.min(1, Math.max(0, Number(obj.current_value || 0) / obj.target_value));
        }
        return sum;
      }, 0);
      const objPercent = (objRatioSum / objectives.length) * 100;
      if (totalTasks > 0) {
        const taskPercent = (completedTasks / totalTasks) * 100;
        percent = Math.round((objPercent + taskPercent) / 2);
      } else {
        percent = Math.round(objPercent);
      }
    } else if (totalTasks > 0) {
      percent = Math.round((completedTasks / totalTasks) * 100);
    } else if (totalMilestones > 0) {
      percent = Math.round((completedMilestones / totalMilestones) * 100);
    } else {
      percent = goal?.status === 'achieved' ? 100 : 0;
    }

    return {
      completedMilestones,
      totalMilestones,
      completedTasks,
      totalTasks,
      percent
    };
  }

  // --- Sprints / Iterations CRUD ---

  async createSprint(data: Partial<ProjectSprint>): Promise<ProjectSprint> {
    const currentUser = this.authService.user();
    const projectId =
      data.project_id ||
      this.projectService.activeProject()?.id ||
      this.projectService.projects()[0]?.id ||
      '';

    const existingCount = this.getSprintsForProject(projectId).length;
    const now = new Date().toISOString();

    const newSprint: ProjectSprint = {
      id: crypto.randomUUID(),
      project_id: projectId,
      user_id: currentUser?.id,
      name: (data.name || '').trim() || `Sprint ${existingCount + 1}`,
      goal: (data.goal || '').trim(),
      status: (data.status as SprintStatus) || 'planned',
      start_date: data.start_date || undefined,
      end_date: data.end_date || undefined,
      created_at: now,
      updated_at: now
    };

    this.sprints.update(list => [newSprint, ...list]);
    this.saveToStorage();
    this.projectService.logActivity(projectId, 'Sprint Created', `Created sprint "${newSprint.name}"`);

    if (currentUser?.id && this.supabaseService.isOnline() && this.supabaseService.isConfigured && isValidUuid(projectId)) {
      try {
        const payload: any = {
          ...newSprint,
          start_date: newSprint.start_date && newSprint.start_date.trim() !== '' ? newSprint.start_date : null,
          end_date: newSprint.end_date && newSprint.end_date.trim() !== '' ? newSprint.end_date : null
        };
        const { error } = await this.supabaseService.supabase
          .from('project_sprints')
          .upsert([payload]);
        if (error) {
          console.error('[PlanningService] Failed to create sprint in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[PlanningService] Exception creating sprint in Supabase:', e);
      }
    }

    return newSprint;
  }

  async updateSprint(id: string, updates: Partial<ProjectSprint>): Promise<ProjectSprint | null> {
    const existing = this.sprints().find(s => s.id === id);
    if (!existing) return null;

    const cleanName = updates.name !== undefined ? updates.name.trim() : existing.name;
    const updated: ProjectSprint = {
      ...existing,
      ...updates,
      name: cleanName || existing.name,
      updated_at: new Date().toISOString()
    };

    this.sprints.update(list => list.map(s => (s.id === id ? updated : s)));
    this.saveToStorage();

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const payload: any = {
          name: updated.name,
          goal: updated.goal,
          status: updated.status,
          start_date: updated.start_date && updated.start_date.trim() !== '' ? updated.start_date : null,
          end_date: updated.end_date && updated.end_date.trim() !== '' ? updated.end_date : null,
          completed_at: updated.completed_at || null,
          updated_at: updated.updated_at
        };
        const { error } = await this.supabaseService.supabase
          .from('project_sprints')
          .update(payload)
          .eq('id', id);
        if (error) {
          console.error('[PlanningService] Failed to update sprint in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[PlanningService] Exception updating sprint in Supabase:', e);
      }
    }

    return updated;
  }

  async startSprint(id: string): Promise<ProjectSprint | null> {
    const existing = this.sprints().find(s => s.id === id);
    if (!existing) return null;

    const today = new Date().toISOString().slice(0, 10);
    const updated = await this.updateSprint(id, {
      status: 'active',
      start_date: existing.start_date || today
    });
    if (updated) {
      this.projectService.logActivity(existing.project_id, 'Sprint Started', `Started sprint "${updated.name}"`);
      try {
        this.injector?.get(PushNotificationService)?.notifySprintStarted?.(updated.name, updated.end_date);
      } catch {}
    }
    return updated;
  }

  async endSprint(id: string, carryOverSprintId?: string | null): Promise<{ sprint: ProjectSprint | null; carriedCount: number }> {
    const existing = this.sprints().find(s => s.id === id);
    if (!existing) return { sprint: null, carriedCount: 0 };

    const now = new Date().toISOString();
    const updated = await this.updateSprint(id, {
      status: 'completed',
      completed_at: now,
      end_date: existing.end_date || now.slice(0, 10)
    });

    let carriedCount = 0;
    try {
      const taskService = this.injector?.get(TaskService);
      if (taskService) {
        const unfinished = taskService.tasks().filter(
          t => t.sprint_id === id && !(t.completed || t.status.toLowerCase() === 'done')
        );
        const targetSprint = carryOverSprintId || undefined;
        for (const t of unfinished) {
          await taskService.updateTask(t.id, { sprint_id: targetSprint });
          carriedCount++;
        }
      }
    } catch (e) {
      console.warn('[PlanningService] Error carrying over unfinished sprint tasks:', e);
    }

    if (updated) {
      this.projectService.logActivity(
        existing.project_id,
        'Sprint Completed',
        `Ended sprint "${updated.name}" (${carriedCount} unfinished task(s) carried over)`
      );
    }
    return { sprint: updated, carriedCount };
  }

  async deleteSprint(id: string): Promise<boolean> {
    const existing = this.sprints().find(s => s.id === id);
    if (!existing) return false;

    this.sprints.update(list => list.filter(s => s.id !== id));
    this.saveToStorage();
    this.projectService.logActivity(existing.project_id, 'Sprint Deleted', `Deleted sprint "${existing.name}"`);

    try {
      const taskService = this.injector?.get(TaskService);
      if (taskService) {
        const linked = taskService.tasks().filter(t => t.sprint_id === id);
        for (const t of linked) {
          await taskService.updateTask(t.id, { sprint_id: undefined });
        }
      }
    } catch (e) {
      console.warn('[PlanningService] Could not unlink tasks from deleted sprint:', e);
    }

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const { error } = await this.supabaseService.supabase
          .from('project_sprints')
          .delete()
          .eq('id', id);
        if (error) {
          console.error('[PlanningService] Failed to delete sprint in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[PlanningService] Exception deleting sprint in Supabase:', e);
      }
    }

    return true;
  }

  async moveTaskToSprint(taskId: string, sprintId?: string): Promise<void> {
    const taskService = this.injector?.get(TaskService);
    if (!taskService) return;
    await taskService.updateTask(taskId, { sprint_id: sprintId || undefined });
  }

  getSprintsForProject(projectId?: string | null): ProjectSprint[] {
    if (!projectId) return [];
    return this.sprints().filter(s => s.project_id === projectId);
  }

  getSprintById(sprintId?: string | null): ProjectSprint | undefined {
    if (!sprintId) return undefined;
    return this.sprints().find(s => s.id === sprintId);
  }

  getTasksForSprint(sprintId: string, tasksOverride?: Task[]): Task[] {
    const allTasks = tasksOverride ?? this.getAllTasks();
    return allTasks.filter(t => t.sprint_id === sprintId);
  }

  getSprintProgress(sprintId: string, tasksOverride?: Task[]): SprintProgress {
    const sprintTasks = this.getTasksForSprint(sprintId, tasksOverride);
    const total = sprintTasks.length;
    const completed = sprintTasks.filter(t => t.completed || t.status.toLowerCase() === 'done').length;
    const remaining = Math.max(0, total - completed);
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, remaining, percent };
  }

  // --- Releases / Versions CRUD ---

  async createRelease(data: Partial<ProjectRelease>): Promise<ProjectRelease> {
    const currentUser = this.authService.user();
    const projectId =
      data.project_id ||
      this.projectService.activeProject()?.id ||
      this.projectService.projects()[0]?.id ||
      '';
    const now = new Date().toISOString();

    const newRelease: ProjectRelease = {
      id: crypto.randomUUID(),
      project_id: projectId,
      user_id: currentUser?.id,
      name: (data.name || '').trim() || 'v1.0.0',
      status: (data.status as ReleaseStatus) || 'planned',
      target_date: data.target_date || undefined,
      release_notes: (data.release_notes || '').trim(),
      created_at: now,
      updated_at: now
    };

    this.releases.update(list => [newRelease, ...list]);
    this.saveToStorage();
    this.projectService.logActivity(projectId, 'Release Created', `Created release "${newRelease.name}"`);

    if (currentUser?.id && this.supabaseService.isOnline() && this.supabaseService.isConfigured && isValidUuid(projectId)) {
      try {
        const payload: any = {
          ...newRelease,
          target_date: newRelease.target_date && newRelease.target_date.trim() !== '' ? newRelease.target_date : null
        };
        const { error } = await this.supabaseService.supabase
          .from('project_releases')
          .upsert([payload]);
        if (error) console.error('[PlanningService] Failed to create release:', error.message);
      } catch (e) {
        console.error('[PlanningService] Exception creating release:', e);
      }
    }

    return newRelease;
  }

  async updateRelease(id: string, updates: Partial<ProjectRelease>): Promise<ProjectRelease | null> {
    const existing = this.releases().find(r => r.id === id);
    if (!existing) return null;

    const updated: ProjectRelease = {
      ...existing,
      ...updates,
      name: updates.name !== undefined ? (updates.name.trim() || existing.name) : existing.name,
      updated_at: new Date().toISOString()
    };

    this.releases.update(list => list.map(r => (r.id === id ? updated : r)));
    this.saveToStorage();

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const payload: any = {
          name: updated.name,
          status: updated.status,
          target_date: updated.target_date && updated.target_date.trim() !== '' ? updated.target_date : null,
          released_at: updated.released_at || null,
          release_notes: updated.release_notes || '',
          updated_at: updated.updated_at
        };
        const { error } = await this.supabaseService.supabase
          .from('project_releases')
          .update(payload)
          .eq('id', id);
        if (error) console.error('[PlanningService] Failed to update release:', error.message);
      } catch (e) {
        console.error('[PlanningService] Exception updating release:', e);
      }
    }

    return updated;
  }

  async publishRelease(id: string): Promise<ProjectRelease | null> {
    const existing = this.releases().find(r => r.id === id);
    if (!existing) return null;
    const notes = existing.release_notes?.trim() ? existing.release_notes : this.generateReleaseNotes(id);
    const updated = await this.updateRelease(id, {
      status: 'released',
      released_at: new Date().toISOString(),
      release_notes: notes
    });
    if (updated) {
      this.projectService.logActivity(existing.project_id, 'Release Published', `Published release "${updated.name}"`);
    }
    return updated;
  }

  async deleteRelease(id: string): Promise<boolean> {
    const existing = this.releases().find(r => r.id === id);
    if (!existing) return false;

    this.releases.update(list => list.filter(r => r.id !== id));
    this.saveToStorage();

    try {
      const taskService = this.injector?.get(TaskService);
      if (taskService) {
        const linked = taskService.tasks().filter(t => t.release_id === id);
        for (const t of linked) {
          await taskService.updateTask(t.id, { release_id: undefined });
        }
      }
    } catch {}

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        await this.supabaseService.supabase.from('project_releases').delete().eq('id', id);
      } catch {}
    }

    return true;
  }

  async assignTaskToRelease(taskId: string, releaseId?: string): Promise<void> {
    const taskService = this.injector?.get(TaskService);
    if (!taskService) return;
    await taskService.updateTask(taskId, { release_id: releaseId || undefined });
  }

  getReleasesForProject(projectId?: string | null): ProjectRelease[] {
    if (!projectId) return [];
    return this.releases().filter(r => r.project_id === projectId);
  }

  getTasksForRelease(releaseId: string, tasksOverride?: Task[]): Task[] {
    const allTasks = tasksOverride ?? this.getAllTasks();
    return allTasks.filter(t => t.release_id === releaseId);
  }

  getReleaseProgress(releaseId: string, tasksOverride?: Task[]): { completed: number; total: number; percent: number } {
    const relTasks = this.getTasksForRelease(releaseId, tasksOverride);
    const total = relTasks.length;
    if (total === 0) {
      const rel = this.releases().find(r => r.id === releaseId);
      return { completed: 0, total: 0, percent: rel?.status === 'released' ? 100 : 0 };
    }
    const completed = relTasks.filter(t => t.completed || t.status.toLowerCase() === 'done').length;
    return { completed, total, percent: Math.round((completed / total) * 100) };
  }

  generateReleaseNotes(releaseId: string, tasksOverride?: Task[]): string {
    const rel = this.releases().find(r => r.id === releaseId);
    const tasks = this.getTasksForRelease(releaseId, tasksOverride);
    const features = tasks.filter(t => t.type === 'story' || t.type === 'epic');
    const fixes = tasks.filter(t => t.type === 'bug');
    const chores = tasks.filter(t => t.type === 'task');

    const lines: string[] = [`## ${rel?.name || 'Release'} Changelog`];
    if (features.length > 0) {
      lines.push('', '### Features & Stories', ...features.map(t => `- ${t.title}`));
    }
    if (fixes.length > 0) {
      lines.push('', '### Bug Fixes', ...fixes.map(t => `- ${t.title}`));
    }
    if (chores.length > 0) {
      lines.push('', '### Tasks & Improvements', ...chores.map(t => `- ${t.title}`));
    }
    return lines.join('\n');
  }

  deletePlanningForProject(projectId: string) {
    this.goals.update(list => list.filter(g => g.project_id !== projectId));
    this.milestones.update(list => list.filter(m => m.project_id !== projectId));
    this.sprints.update(list => list.filter(s => s.project_id !== projectId));
    this.releases.update(list => list.filter(r => r.project_id !== projectId));
    this.saveToStorage();
  }

  resetState() {
    const currentUser = this.authService.user();
    if (currentUser?.id && typeof localStorage !== 'undefined') {
      localStorage.removeItem(this.getStorageKey(currentUser.id));
    }
    this.goals.set([]);
    this.milestones.set([]);
    this.sprints.set([]);
    this.releases.set([]);
  }
}
