import { Task } from '../../models/project.model';

export interface MyWorkUserIdentity {
  id?: string;
  email?: string;
  name?: string;
}

export interface MyWorkBuckets {
  dueToday: Task[];
  inProgress: Task[];
  upNext: Task[];
  overdue: Task[];
  urgentOrBlocked: Task[];
  recentlyCompleted: Task[];
  totalActiveCount: number;
  projectCount: number;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isTaskAssignedToUser(task: Task, identity: MyWorkUserIdentity): boolean {
  const assignee = (task.assignee || '').trim().toLowerCase();
  if (!assignee || assignee === 'unassigned') return false;
  if (assignee === 'self' || assignee === 'me') return true;

  const candidates = [
    identity.id,
    identity.email,
    identity.email ? identity.email.split('@')[0] : undefined,
    identity.name
  ]
    .filter((v): v is string => !!v && v.trim().length > 0)
    .map(v => v.trim().toLowerCase());

  return candidates.some(c => assignee === c || assignee.includes(c));
}

function isCompletedTask(t: Task): boolean {
  const st = (t.status || '').toLowerCase();
  return !!t.completed || st === 'done' || st === 'closed';
}

function isInProgressStatus(status?: string): boolean {
  const st = (status || '').toLowerCase();
  return (
    st.includes('progress') ||
    st.includes('doing') ||
    st.includes('review') ||
    st.includes('testing') ||
    st.includes('qa')
  );
}

export function buildMyWorkBuckets(
  allTasks: Task[],
  accessibleProjectIds: Set<string>,
  blockedTaskIds: Set<string>,
  identity: MyWorkUserIdentity,
  options: { scope?: 'mine' | 'all'; todayStr?: string; nowMs?: number } = {}
): MyWorkBuckets {
  const scope = options.scope || 'mine';
  const todayStr = options.todayStr || getTodayIsoDate();
  const nowMs = options.nowMs ?? Date.now();
  const sevenDaysAgoMs = nowMs - 7 * 86400000;

  const scopedTasks = allTasks.filter(t => {
    if (t.deleted_at) return false;
    if (accessibleProjectIds.size > 0 && t.project_id && !accessibleProjectIds.has(t.project_id)) {
      return false;
    }
    if (scope === 'mine') {
      return isTaskAssignedToUser(t, identity);
    }
    return true;
  });

  const dueToday: Task[] = [];
  const inProgress: Task[] = [];
  const upNext: Task[] = [];
  const overdue: Task[] = [];
  const urgentOrBlocked: Task[] = [];
  const recentlyCompleted: Task[] = [];
  const projectsSeen = new Set<string>();

  for (const t of scopedTasks) {
    if (t.project_id) projectsSeen.add(t.project_id);

    if (isCompletedTask(t)) {
      const updatedMs = new Date(t.updated_at || t.created_at || 0).getTime();
      if (!isNaN(updatedMs) && updatedMs >= sevenDaysAgoMs) {
        recentlyCompleted.push(t);
      }
      continue;
    }

    const due = (t.due_date || '').slice(0, 10);
    const isOverdue = !!due && due < todayStr;
    const isDueToday = !!due && due === todayStr;
    const isUrgent = (t.priority || '').toLowerCase() === 'urgent';
    const isBlocked = blockedTaskIds.has(t.id);

    if (isUrgent || isBlocked) {
      urgentOrBlocked.push(t);
    }

    if (isOverdue) {
      overdue.push(t);
    } else if (isDueToday) {
      dueToday.push(t);
    }

    if (isInProgressStatus(t.status)) {
      inProgress.push(t);
    } else if (!isOverdue && !isDueToday) {
      upNext.push(t);
    }
  }

  // Sort recently completed newest first
  recentlyCompleted.sort((a, b) =>
    new Date(b.updated_at || b.created_at || 0).getTime() -
    new Date(a.updated_at || a.created_at || 0).getTime()
  );

  // Sort overdue oldest due date first
  overdue.sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));

  const totalActiveCount = scopedTasks.filter(t => !isCompletedTask(t)).length;

  return {
    dueToday,
    inProgress,
    upNext,
    overdue,
    urgentOrBlocked,
    recentlyCompleted,
    totalActiveCount,
    projectCount: projectsSeen.size
  };
}
