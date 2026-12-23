import { Task } from '../../models/project.model';

export interface DueQueryFilter {
  op: '<' | '<=' | '>' | '>=' | '=' | 'overdue' | 'today';
  date?: string; // YYYY-MM-DD
}

export interface ParsedTaskQuery {
  assignees: string[];
  statuses: string[];
  priorities: string[];
  types: string[];
  labels: string[];
  dueFilters: DueQueryFilter[];
  textTokens: string[];
  hasOperators: boolean;
}

export interface TaskQueryContext {
  currentUserNames?: string[];
  taskKey?: string;
  todayStr?: string;
}

const OPERATOR_REGEX = /(assignee|status|priority|type|label|tag|due):(?:"([^"]+)"|'([^']+)'|(\S+))/gi;

function normalizeSlug(val: string): string {
  return (val || '').toLowerCase().replace(/[\s_-]+/g, '');
}

export function hasQueryOperators(raw: string): boolean {
  if (!raw) return false;
  OPERATOR_REGEX.lastIndex = 0;
  return OPERATOR_REGEX.test(raw);
}

export function parseTaskQuery(raw: string): ParsedTaskQuery {
  const result: ParsedTaskQuery = {
    assignees: [],
    statuses: [],
    priorities: [],
    types: [],
    labels: [],
    dueFilters: [],
    textTokens: [],
    hasOperators: false
  };

  if (!raw || !raw.trim()) return result;

  let remaining = raw;
  OPERATOR_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = OPERATOR_REGEX.exec(raw)) !== null) {
    result.hasOperators = true;
    const key = match[1].toLowerCase();
    const val = (match[2] || match[3] || match[4] || '').trim();
    if (!val) continue;

    if (key === 'assignee') {
      result.assignees.push(val.toLowerCase());
    } else if (key === 'status') {
      result.statuses.push(val.toLowerCase());
    } else if (key === 'priority') {
      result.priorities.push(val.toLowerCase());
    } else if (key === 'type') {
      result.types.push(val.toLowerCase());
    } else if (key === 'label' || key === 'tag') {
      result.labels.push(val.replace(/^#/, '').toLowerCase());
    } else if (key === 'due') {
      const lowerVal = val.toLowerCase();
      if (lowerVal === 'overdue') {
        result.dueFilters.push({ op: 'overdue' });
      } else if (lowerVal === 'today') {
        result.dueFilters.push({ op: 'today' });
      } else {
        const cmp = val.match(/^(<=|>=|<|>|=)?(\d{4}-\d{2}-\d{2})$/);
        if (cmp) {
          result.dueFilters.push({
            op: (cmp[1] as DueQueryFilter['op']) || '=',
            date: cmp[2]
          });
        }
      }
    }
  }

  remaining = raw.replace(OPERATOR_REGEX, ' ').trim();
  if (remaining) {
    result.textTokens = remaining.toLowerCase().split(/\s+/).filter(Boolean);
  }

  return result;
}

export function matchesTaskQuery(task: Task, query: ParsedTaskQuery, ctx: TaskQueryContext = {}): boolean {
  // 1. Assignee filters
  if (query.assignees.length > 0) {
    const taskAssignee = (task.assignee || 'Unassigned').toLowerCase();
    const myNames = (ctx.currentUserNames || []).map(n => n.toLowerCase()).filter(Boolean);

    const matchedAssignee = query.assignees.some(qA => {
      if (qA === 'me') {
        if (myNames.length === 0) return taskAssignee !== 'unassigned' && taskAssignee !== '';
        return myNames.some(mn => taskAssignee === mn || taskAssignee.includes(mn) || mn.includes(taskAssignee));
      }
      if (qA === 'unassigned' || qA === 'none') {
        return !task.assignee || taskAssignee === 'unassigned';
      }
      return taskAssignee.includes(qA);
    });
    if (!matchedAssignee) return false;
  }

  // 2. Status filters (supports status:in-progress and status:"In Progress")
  if (query.statuses.length > 0) {
    const taskStatusNorm = normalizeSlug(task.status || '');
    const matchedStatus = query.statuses.some(qS => {
      const qNorm = normalizeSlug(qS);
      return taskStatusNorm === qNorm || taskStatusNorm.includes(qNorm);
    });
    if (!matchedStatus) return false;
  }

  // 3. Priority filters
  if (query.priorities.length > 0) {
    const taskPri = (task.priority || 'medium').toLowerCase();
    if (!query.priorities.includes(taskPri)) return false;
  }

  // 4. Type filters
  if (query.types.length > 0) {
    const taskType = (task.type || 'task').toLowerCase();
    if (!query.types.includes(taskType)) return false;
  }

  // 5. Label filters
  if (query.labels.length > 0) {
    const taskLabels = (task.labels || []).map(l => l.replace(/^#/, '').toLowerCase());
    const allMatched = query.labels.every(qL => taskLabels.some(tl => tl === qL || tl.includes(qL)));
    if (!allMatched) return false;
  }

  // 6. Due date filters
  if (query.dueFilters.length > 0) {
    const due = (task.due_date || '').slice(0, 10);
    if (!due) return false;

    const today = ctx.todayStr || new Date().toISOString().slice(0, 10);
    for (const df of query.dueFilters) {
      if (df.op === 'overdue') {
        if (due >= today || task.completed) return false;
      } else if (df.op === 'today') {
        if (due !== today) return false;
      } else if (df.date) {
        if (df.op === '<' && !(due < df.date)) return false;
        if (df.op === '<=' && !(due <= df.date)) return false;
        if (df.op === '>' && !(due > df.date)) return false;
        if (df.op === '>=' && !(due >= df.date)) return false;
        if (df.op === '=' && !(due === df.date)) return false;
      }
    }
  }

  // 7. Free-text tokens
  if (query.textTokens.length > 0) {
    const blob = `${task.title} ${task.description || ''} ${task.id} ${ctx.taskKey || ''} ${(task.labels || []).join(' ')} ${task.assignee || ''}`.toLowerCase();
    for (const tok of query.textTokens) {
      if (!blob.includes(tok)) return false;
    }
  }

  return true;
}
