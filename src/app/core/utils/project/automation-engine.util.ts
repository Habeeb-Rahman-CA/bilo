import {
  Task,
  AutomationRule,
  AutomationCondition,
  AutomationTriggerType,
  AutomationAction
} from '../../models/project.model';

export interface AutomationPreset {
  key: string;
  name: string;
  description: string;
  trigger_type: AutomationTriggerType;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
}

export const AUTOMATION_TRIGGERS: { value: AutomationTriggerType; label: string }[] = [
  { value: 'status_changed', label: 'Task status changes' },
  { value: 'priority_changed', label: 'Task priority changes' },
  { value: 'pr_merged', label: 'Pull Request is merged' },
  { value: 'task_created', label: 'Task is created' },
  { value: 'assignee_changed', label: 'Task assignee changes' },
  { value: 'comment_added', label: 'Comment is added' }
];

export const AUTOMATION_ACTIONS: { value: AutomationAction['type']; label: string; needsValue: boolean; placeholder?: string }[] = [
  { value: 'set_status', label: 'Move to status', needsValue: true, placeholder: 'Done' },
  { value: 'archive_task', label: 'Move to Archive', needsValue: false },
  { value: 'notify_reporter', label: 'Notify reporter', needsValue: false },
  { value: 'notify_admin', label: 'Notify project admin', needsValue: false },
  { value: 'notify_assignee', label: 'Notify assignee', needsValue: false },
  { value: 'set_priority', label: 'Set priority', needsValue: true, placeholder: 'urgent' },
  { value: 'assign_user', label: 'Assign to user', needsValue: true, placeholder: 'Username or email' },
  { value: 'add_label', label: 'Add label', needsValue: true, placeholder: 'needs-review' }
];

export const BUILT_IN_AUTOMATION_PRESETS: AutomationPreset[] = [
  {
    key: 'done_archive_notify',
    name: 'Archive & Notify Reporter on Done',
    description: 'WHEN task becomes Done → Move to Archive → Notify reporter',
    trigger_type: 'status_changed',
    conditions: [{ field: 'status', operator: 'equals', value: 'Done' }],
    actions: [
      { type: 'archive_task' },
      { type: 'notify_reporter' }
    ]
  },
  {
    key: 'urgent_notify_admin',
    name: 'Escalate Urgent Tasks',
    description: 'WHEN priority = Urgent → Notify project admin',
    trigger_type: 'priority_changed',
    conditions: [{ field: 'priority', operator: 'equals', value: 'urgent' }],
    actions: [
      { type: 'notify_admin' }
    ]
  },
  {
    key: 'pr_merged_done',
    name: 'Auto-Complete on PR Merge',
    description: 'WHEN PR merged → Move task to Done',
    trigger_type: 'pr_merged',
    conditions: [],
    actions: [
      { type: 'set_status', value: 'Done' }
    ]
  }
];

function getTaskFieldValues(task: Task, field: AutomationCondition['field']): string[] {
  switch (field) {
    case 'status':
      return [(task.status || '').toLowerCase()];
    case 'priority':
      return [(task.priority || '').toLowerCase()];
    case 'type':
      return [(task.type || '').toLowerCase()];
    case 'assignee':
      return [(task.assignee || '').toLowerCase()];
    case 'label':
      return (task.labels || []).map(l => l.toLowerCase());
    default:
      return [];
  }
}

export function evaluateAutomationCondition(task: Task, cond: AutomationCondition): boolean {
  const target = (cond.value || '').trim().toLowerCase();
  if (!target) return true;
  const values = getTaskFieldValues(task, cond.field);

  switch (cond.operator) {
    case 'equals':
      return values.some(v => v === target);
    case 'not_equals':
      return values.every(v => v !== target);
    case 'contains':
      return values.some(v => v.includes(target));
    default:
      return false;
  }
}

export function evaluateAutomationConditions(task: Task, conditions: AutomationCondition[] = []): boolean {
  if (!conditions || conditions.length === 0) return true;
  return conditions.every(c => evaluateAutomationCondition(task, c));
}

export function findMatchingAutomationRules(
  rules: AutomationRule[],
  projectId: string,
  trigger: AutomationTriggerType,
  task: Task
): AutomationRule[] {
  return rules.filter(
    r =>
      r.enabled &&
      r.project_id === projectId &&
      r.trigger_type === trigger &&
      evaluateAutomationConditions(task, r.conditions)
  );
}

export function formatAutomationRuleSummary(rule: Pick<AutomationRule, 'trigger_type' | 'conditions' | 'actions'>): string {
  const trig = AUTOMATION_TRIGGERS.find(t => t.value === rule.trigger_type)?.label || rule.trigger_type;
  const condStr = (rule.conditions || []).length > 0
    ? ' IF ' + rule.conditions.map(c => `${c.field} ${c.operator === 'equals' ? '=' : c.operator === 'not_equals' ? '≠' : '~'} "${c.value}"`).join(' AND ')
    : '';
  const actStr = (rule.actions || []).map(a => {
    const def = AUTOMATION_ACTIONS.find(x => x.value === a.type);
    const label = def ? def.label : a.type;
    return a.value ? `${label} (${a.value})` : label;
  }).join(' → ');
  return `WHEN ${trig}${condStr} → ${actStr || 'No actions'}`;
}
