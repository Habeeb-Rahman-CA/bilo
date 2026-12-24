import { Injectable, signal, Injector } from '@angular/core';
import { SupabaseService } from '../auth/supabase.service';
import { AuthService } from '../auth/auth.service';
import { PushNotificationService } from '../platform/push-notification.service';
import { ProjectService } from '../project/project.service';
import { TaskService } from '../project/task.service';
import {
  Task,
  AutomationRule,
  AutomationTriggerType,
  AutomationCondition,
  AutomationAction,
  AutomationExecutionLog,
  TaskPriority
} from '../../models/project.model';
import {
  findMatchingAutomationRules,
  BUILT_IN_AUTOMATION_PRESETS
} from '../../utils/project/automation-engine.util';

@Injectable({
  providedIn: 'root'
})
export class AutomationService {
  rules = signal<AutomationRule[]>([]);
  executionLogs = signal<AutomationExecutionLog[]>([]);
  loading = signal<boolean>(false);

  private readonly STORAGE_RULES_KEY = 'bilo_project_automations';
  private readonly STORAGE_LOGS_KEY = 'bilo_automation_logs';
  private executingTaskIds = new Set<string>();

  constructor(
    private supabaseService: SupabaseService,
    private authService: AuthService,
    private injector: Injector
  ) {
    this.loadFromStorage();
  }

  private loadFromStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      const r = localStorage.getItem(this.STORAGE_RULES_KEY);
      if (r) this.rules.set(JSON.parse(r));
      const l = localStorage.getItem(this.STORAGE_LOGS_KEY);
      if (l) this.executionLogs.set(JSON.parse(l));
    } catch {}
  }

  private saveToStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(this.STORAGE_RULES_KEY, JSON.stringify(this.rules()));
      localStorage.setItem(this.STORAGE_LOGS_KEY, JSON.stringify(this.executionLogs().slice(0, 100)));
    } catch {}
  }

  async loadForProject(projectId: string) {
    if (!projectId || !this.supabaseService.isConfigured || !this.supabaseService.isOnline()) return;
    this.loading.set(true);
    try {
      const { data, error } = await this.supabaseService.supabase
        .from('project_automations')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        this.rules.update(list => [
          ...(data as AutomationRule[]),
          ...list.filter(r => r.project_id !== projectId)
        ]);
        this.saveToStorage();
      }
    } catch (e) {
      console.warn('[AutomationService] loadForProject notice:', e);
    } finally {
      this.loading.set(false);
    }
  }

  getRulesForProject(projectId: string): AutomationRule[] {
    return this.rules().filter(r => r.project_id === projectId);
  }

  getLogsForProject(projectId: string): AutomationExecutionLog[] {
    return this.executionLogs().filter(l => l.project_id === projectId);
  }

  async createRule(
    projectId: string,
    input: {
      name: string;
      trigger_type: AutomationTriggerType;
      conditions: AutomationCondition[];
      actions: AutomationAction[];
    }
  ): Promise<AutomationRule | null> {
    if (!projectId || !input.actions || input.actions.length === 0) return null;
    const now = new Date().toISOString();
    const currentUser = this.authService.user();

    const rule: AutomationRule = {
      id: crypto.randomUUID(),
      project_id: projectId,
      user_id: currentUser?.id,
      name: (input.name || 'Untitled Automation').trim(),
      enabled: true,
      trigger_type: input.trigger_type,
      conditions: input.conditions || [],
      actions: input.actions,
      run_count: 0,
      created_at: now,
      updated_at: now
    };

    this.rules.update(list => [rule, ...list]);
    this.saveToStorage();

    if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
      try {
        await this.supabaseService.supabase.from('project_automations').insert([rule]);
      } catch (e) {
        console.warn('[AutomationService] createRule Supabase notice:', e);
      }
    }
    return rule;
  }

  async installPreset(projectId: string, presetKey: string): Promise<AutomationRule | null> {
    const preset = BUILT_IN_AUTOMATION_PRESETS.find(p => p.key === presetKey);
    if (!preset) return null;
    return await this.createRule(projectId, {
      name: preset.name,
      trigger_type: preset.trigger_type,
      conditions: preset.conditions.map(c => ({ ...c })),
      actions: preset.actions.map(a => ({ ...a }))
    });
  }

  async toggleRule(id: string, enabled: boolean): Promise<void> {
    const updatedAt = new Date().toISOString();
    this.rules.update(list =>
      list.map(r => (r.id === id ? { ...r, enabled, updated_at: updatedAt } : r))
    );
    this.saveToStorage();

    if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
      try {
        await this.supabaseService.supabase
          .from('project_automations')
          .update({ enabled, updated_at: updatedAt })
          .eq('id', id);
      } catch {}
    }
  }

  async deleteRule(id: string): Promise<void> {
    this.rules.update(list => list.filter(r => r.id !== id));
    this.saveToStorage();

    if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
      try {
        await this.supabaseService.supabase.from('project_automations').delete().eq('id', id);
      } catch {}
    }
  }

  async evaluateTrigger(trigger: AutomationTriggerType, task: Task): Promise<AutomationExecutionLog[]> {
    if (!task?.project_id || !task?.id) return [];
    // Loop prevention guard
    if (this.executingTaskIds.has(task.id)) return [];

    const matching = findMatchingAutomationRules(this.rules(), task.project_id, trigger, task);
    if (matching.length === 0) return [];

    this.executingTaskIds.add(task.id);
    const logs: AutomationExecutionLog[] = [];

    try {
      const taskService = this.injector.get(TaskService, null);
      const pushService = this.injector.get(PushNotificationService, null);
      const projectService = this.injector.get(ProjectService, null);

      let currentTask: Task = { ...task };

      for (const rule of matching) {
        const executedSummaries: string[] = [];

        for (const action of rule.actions) {
          switch (action.type) {
            case 'set_status':
              if (action.value && taskService && currentTask.status !== action.value) {
                const isDone = action.value.toLowerCase() === 'done';
                await taskService.updateTask(currentTask.id, { status: action.value, completed: isDone });
                currentTask = { ...currentTask, status: action.value, completed: isDone };
                executedSummaries.push(`Moved to "${action.value}"`);
              }
              break;
            case 'set_priority':
              if (action.value && taskService) {
                await taskService.updateTask(currentTask.id, { priority: action.value as TaskPriority });
                currentTask = { ...currentTask, priority: action.value as TaskPriority };
                executedSummaries.push(`Set priority to "${action.value}"`);
              }
              break;
            case 'assign_user':
              if (action.value && taskService) {
                await taskService.updateTask(currentTask.id, { assignee: action.value });
                currentTask = { ...currentTask, assignee: action.value };
                executedSummaries.push(`Assigned to ${action.value}`);
              }
              break;
            case 'add_label':
              if (action.value && taskService) {
                const nextLabels = Array.from(new Set([...(currentTask.labels || []), action.value]));
                await taskService.updateTask(currentTask.id, { labels: nextLabels });
                currentTask = { ...currentTask, labels: nextLabels };
                executedSummaries.push(`Added label #${action.value}`);
              }
              break;
            case 'archive_task':
              if (taskService) {
                const nextLabels = Array.from(new Set([...(currentTask.labels || []), 'archived']));
                await taskService.updateTask(currentTask.id, { completed: true, status: 'Done', labels: nextLabels });
                currentTask = { ...currentTask, completed: true, status: 'Done', labels: nextLabels };
                executedSummaries.push('Moved to Archive');
              }
              break;
            case 'notify_reporter':
              pushService?.sendNotification?.(
                `Automation: ${rule.name}`,
                `Task "${currentTask.title}" triggered reporter notification (${currentTask.reporter || 'Reporter'}).`,
                'status_change'
              );
              executedSummaries.push(`Notified reporter (${currentTask.reporter || 'Reporter'})`);
              break;
            case 'notify_admin':
              pushService?.sendNotification?.(
                `Admin Alert: ${rule.name}`,
                `Task "${currentTask.title}" requires project admin attention (priority: ${currentTask.priority}).`,
                'priority_change'
              );
              executedSummaries.push('Notified project admin');
              break;
            case 'notify_assignee':
              pushService?.sendNotification?.(
                `Automation: ${rule.name}`,
                `Task "${currentTask.title}" updated for assignee ${currentTask.assignee || 'Unassigned'}.`,
                'task_assigned'
              );
              executedSummaries.push(`Notified assignee (${currentTask.assignee || 'Unassigned'})`);
              break;
          }
        }

        const now = new Date().toISOString();
        const logEntry: AutomationExecutionLog = {
          id: crypto.randomUUID(),
          rule_id: rule.id,
          rule_name: rule.name,
          project_id: task.project_id,
          task_id: task.id,
          task_title: task.title,
          trigger_type: trigger,
          actions_summary: executedSummaries,
          executed_at: now
        };
        logs.push(logEntry);

        this.rules.update(list =>
          list.map(r =>
            r.id === rule.id
              ? { ...r, run_count: (r.run_count || 0) + 1, last_run_at: now }
              : r
          )
        );
        projectService?.logActivity?.(
          task.project_id,
          'Automation Executed',
          `Rule "${rule.name}" ran on "${task.title}": ${executedSummaries.join(', ')}`
        );

        if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
          try {
            await this.supabaseService.supabase
              .from('project_automations')
              .update({ run_count: (rule.run_count || 0) + 1, last_run_at: now })
              .eq('id', rule.id);
          } catch {}
        }
      }

      if (logs.length > 0) {
        this.executionLogs.update(list => [...logs, ...list].slice(0, 100));
        this.saveToStorage();
      }
    } finally {
      this.executingTaskIds.delete(task.id);
    }

    return logs;
  }
}
