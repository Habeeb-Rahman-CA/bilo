import { Injectable, signal, Injector } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';
import { ProjectService } from './project.service';
import { TaskService } from './task.service';
import {
  ProjectGoal,
  ProjectMilestone,
  GoalStatus,
  MilestoneStatus,
  Task
} from '../models/project.model';
import { isValidUuid } from '../utils/uuid.util';

export interface MilestoneProgress {
  completed: number;
  total: number;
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
          milestones: this.milestones()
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
      return;
    }

    this.loading.set(true);
    try {
      const sb = this.supabaseService.supabase;
      const [goalsRes, milestonesRes] = await Promise.all([
        sb.from('project_goals').select('*').order('position', { ascending: true }),
        sb.from('project_milestones').select('*').order('position', { ascending: true })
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
          target_date: newGoal.target_date && newGoal.target_date.trim() !== '' ? newGoal.target_date : null
        };
        const { error } = await this.supabaseService.supabase
          .from('project_goals')
          .upsert([payload]);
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
          position: updated.position,
          updated_at: updated.updated_at
        };
        const { error } = await this.supabaseService.supabase
          .from('project_goals')
          .update(payload)
          .eq('id', id);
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

  getGoalProgress(goalId: string, tasksOverride?: Task[]): GoalProgress {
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
    if (totalTasks > 0) {
      percent = Math.round((completedTasks / totalTasks) * 100);
    } else if (totalMilestones > 0) {
      percent = Math.round((completedMilestones / totalMilestones) * 100);
    } else {
      const goal = this.getGoalById(goalId);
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

  deletePlanningForProject(projectId: string) {
    this.goals.update(list => list.filter(g => g.project_id !== projectId));
    this.milestones.update(list => list.filter(m => m.project_id !== projectId));
    this.saveToStorage();
  }

  resetState() {
    const currentUser = this.authService.user();
    if (currentUser?.id && typeof localStorage !== 'undefined') {
      localStorage.removeItem(this.getStorageKey(currentUser.id));
    }
    this.goals.set([]);
    this.milestones.set([]);
  }
}
