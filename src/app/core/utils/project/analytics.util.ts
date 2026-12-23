import { Task, ProjectMilestone, ProjectSprint } from '../../models/project.model';

export type ProjectHealthStatus = 'Healthy' | 'At Risk' | 'Critical';

export interface ProjectHealthRisk {
  id: string;
  severity: 'high' | 'medium';
  category: 'blocked' | 'critical_bug' | 'sprint' | 'capacity' | 'unassigned';
  title: string;
  detail: string;
  count: number;
}

export interface ProjectHealthSummary {
  overall: ProjectHealthStatus;
  score: number;
  progressPercent: number;
  completedTasks: number;
  totalTasks: number;
  overdueCount: number;
  blockedCount: number;
  unassignedCount: number;
  sprintPercent: number | null;
  milestonePercent: number;
  teamCapacityPercent: number;
  overdueCriticalBugsCount: number;
  unfinishedSprintTasksCount: number;
  risks: ProjectHealthRisk[];
}

export interface ProjectAnalyticsSummary {
  projectHealth: ProjectHealthSummary;
  velocityPoints: number;
  velocityTasks7d: number;
  throughputPerWeek: number;
  avgCycleTimeDays: number;
  avgLeadTimeDays: number;
  avgTaskAgeDays: number;
  oldestOpenTaskDays: number;
  overdueCount: number;
  overdueBuckets: { d1to3: number; d4to7: number; d8plus: number };
  blockedCount: number;
  workByAssignee: Array<{ name: string; total: number; completed: number; percent: number }>;
  workByType: Array<{ type: string; count: number; percent: number }>;
  teamCapacity: Array<{
    name: string;
    assignedTasks: number;
    estimatedHours: number;
    availableCapacityHours: number;
    utilizationPercent: number;
    isOverCapacity: boolean;
  }>;
  activeSprint: { name: string; completed: number; total: number; remaining: number; percent: number } | null;
  milestones: Array<{ id: string; title: string; color: string; completed: number; total: number; percent: number }>;
  releaseProgress: {
    completedMilestones: number;
    totalMilestones: number;
    completedTasks: number;
    totalTasks: number;
    percent: number;
  };
}

const MS_PER_DAY = 86400000;

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function computeProjectAnalytics(
  tasks: Task[],
  milestones: ProjectMilestone[],
  sprints: ProjectSprint[],
  blockedTaskIds: ReadonlySet<string>,
  nowMs: number = Date.now(),
  defaultWeeklyCapacityHours: number = 40,
  memberCapacityOverrides: Record<string, number> = {}
): ProjectAnalyticsSummary {
  const today = new Date(nowMs);
  today.setHours(0, 0, 0, 0);
  const todayMs = today.getTime();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const sevenDaysAgoMs = nowMs - 7 * MS_PER_DAY;
  const twentyEightDaysAgoMs = nowMs - 28 * MS_PER_DAY;

  const isDone = (t: Task) => t.completed || (t.status || '').toLowerCase() === 'done';
  const completedTasks = tasks.filter(isDone);
  const openTasks = tasks.filter(t => !isDone(t));

  // 1. Velocity (story points completed + tasks completed in last 7d)
  const completedLast7d = completedTasks.filter(t => {
    const ts = t.updated_at ? new Date(t.updated_at).getTime() : 0;
    return ts >= sevenDaysAgoMs;
  });
  const velocityTasks7d = completedLast7d.length;
  const velocityPoints = completedTasks.reduce((sum, t) => sum + (Number(t.story_points) || 0), 0);

  // 2. Throughput (tasks completed per week over last 4 weeks)
  const completedLast28d = completedTasks.filter(t => {
    const ts = t.updated_at ? new Date(t.updated_at).getTime() : 0;
    return ts >= twentyEightDaysAgoMs;
  });
  const throughputPerWeek = round1(completedLast28d.length / 4);

  // 3. Cycle Time (start_date -> updated_at) & Lead Time (created_at -> updated_at)
  let cycleSum = 0;
  let cycleCount = 0;
  let leadSum = 0;
  let leadCount = 0;

  for (const t of completedTasks) {
    const endMs = t.updated_at ? new Date(t.updated_at).getTime() : 0;
    const createdMs = t.created_at ? new Date(t.created_at).getTime() : 0;
    const startMs = t.start_date ? new Date(t.start_date + 'T00:00:00').getTime() : createdMs;

    if (endMs > 0 && startMs > 0 && endMs >= startMs) {
      cycleSum += (endMs - startMs) / MS_PER_DAY;
      cycleCount++;
    }
    if (endMs > 0 && createdMs > 0 && endMs >= createdMs) {
      leadSum += (endMs - createdMs) / MS_PER_DAY;
      leadCount++;
    }
  }

  const avgCycleTimeDays = cycleCount > 0 ? round1(cycleSum / cycleCount) : 0;
  const avgLeadTimeDays = leadCount > 0 ? round1(leadSum / leadCount) : 0;

  // 4. Task Aging (open tasks)
  let ageSum = 0;
  let ageCount = 0;
  let oldestOpenTaskDays = 0;
  for (const t of openTasks) {
    const createdMs = t.created_at ? new Date(t.created_at).getTime() : 0;
    if (createdMs > 0 && nowMs >= createdMs) {
      const days = (nowMs - createdMs) / MS_PER_DAY;
      ageSum += days;
      ageCount++;
      if (days > oldestOpenTaskDays) oldestOpenTaskDays = days;
    }
  }
  const avgTaskAgeDays = ageCount > 0 ? round1(ageSum / ageCount) : 0;
  oldestOpenTaskDays = Math.floor(oldestOpenTaskDays);

  // 5. Overdue Trends
  const overdueBuckets = { d1to3: 0, d4to7: 0, d8plus: 0 };
  let overdueCount = 0;
  for (const t of openTasks) {
    const due = (t.due_date || '').slice(0, 10);
    if (due && due < todayStr) {
      overdueCount++;
      const dueMs = new Date(due + 'T00:00:00').getTime();
      const overdueDays = Math.max(1, Math.floor((todayMs - dueMs) / MS_PER_DAY));
      if (overdueDays <= 3) overdueBuckets.d1to3++;
      else if (overdueDays <= 7) overdueBuckets.d4to7++;
      else overdueBuckets.d8plus++;
    }
  }

  // 6. Blocked Count
  const blockedCount = openTasks.filter(t => blockedTaskIds.has(t.id)).length;

  // 7. Work Distribution (by Assignee & Type)
  const assigneeMap = new Map<string, { total: number; completed: number }>();
  const typeMap = new Map<string, number>();

  for (const t of tasks) {
    const asg = (t.assignee || 'Unassigned').trim() || 'Unassigned';
    const cur = assigneeMap.get(asg) || { total: 0, completed: 0 };
    cur.total++;
    if (isDone(t)) cur.completed++;
    assigneeMap.set(asg, cur);

    const tp = (t.type || 'task').toLowerCase();
    typeMap.set(tp, (typeMap.get(tp) || 0) + 1);
  }

  const totalTasks = tasks.length;
  const workByAssignee = Array.from(assigneeMap.entries())
    .map(([name, stats]) => ({
      name,
      total: stats.total,
      completed: stats.completed,
      percent: totalTasks > 0 ? Math.round((stats.total / totalTasks) * 100) : 0
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  const workByType = ['epic', 'story', 'task', 'bug']
    .map(type => {
      const count = typeMap.get(type) || 0;
      return {
        type,
        count,
        percent: totalTasks > 0 ? Math.round((count / totalTasks) * 100) : 0
      };
    })
    .filter(x => x.count > 0);

  // 7b. Team Workload & Capacity (open assigned tasks vs weekly available hours)
  const capMap = new Map<string, { assignedTasks: number; estimatedHours: number }>();
  for (const t of openTasks) {
    const asg = (t.assignee || 'Unassigned').trim() || 'Unassigned';
    if (asg.toLowerCase() === 'unassigned') continue;
    const cur = capMap.get(asg) || { assignedTasks: 0, estimatedHours: 0 };
    cur.assignedTasks++;
    const hrs =
      t.remaining_hours !== undefined && t.remaining_hours !== null
        ? Number(t.remaining_hours)
        : t.estimated_hours !== undefined && t.estimated_hours !== null
          ? Number(t.estimated_hours)
          : 4; // default 4h when unestimated so workload is still visible
    cur.estimatedHours += Math.max(0, isNaN(hrs) ? 0 : hrs);
    capMap.set(asg, cur);
  }

  const teamCapacity = Array.from(capMap.entries())
    .map(([name, stats]) => {
      const cap = Math.max(1, Number(memberCapacityOverrides[name] ?? defaultWeeklyCapacityHours) || 40);
      const est = round1(stats.estimatedHours);
      const utilizationPercent = Math.round((est / cap) * 100);
      return {
        name,
        assignedTasks: stats.assignedTasks,
        estimatedHours: est,
        availableCapacityHours: cap,
        utilizationPercent,
        isOverCapacity: utilizationPercent > 100
      };
    })
    .sort((a, b) => b.utilizationPercent - a.utilizationPercent);

  // 8. Active Sprint Progress
  const activeSp = sprints.find(s => s.status === 'active') || null;
  let activeSprint: ProjectAnalyticsSummary['activeSprint'] = null;
  if (activeSp) {
    const spTasks = tasks.filter(t => t.sprint_id === activeSp.id);
    const spDone = spTasks.filter(isDone).length;
    const spTotal = spTasks.length;
    activeSprint = {
      name: activeSp.name,
      completed: spDone,
      total: spTotal,
      remaining: Math.max(0, spTotal - spDone),
      percent: spTotal > 0 ? Math.round((spDone / spTotal) * 100) : 0
    };
  }

  // 9. Milestone Progress
  const milestoneList = milestones.map(ms => {
    const msTasks = tasks.filter(t => t.milestone_id === ms.id);
    const msDone = msTasks.filter(isDone).length;
    const msTotal = msTasks.length;
    const pct = msTotal > 0 ? Math.round((msDone / msTotal) * 100) : (ms.status === 'completed' ? 100 : 0);
    return {
      id: ms.id,
      title: ms.title,
      color: ms.color || '#8b5cf6',
      completed: msDone,
      total: msTotal,
      percent: pct
    };
  });

  // 10. Release Progress
  const completedMilestones = milestones.filter(m => m.status === 'completed').length;
  const totalMilestones = milestones.length;
  const releasePercent =
    totalTasks > 0
      ? Math.round((completedTasks.length / totalTasks) * 100)
      : totalMilestones > 0
        ? Math.round((completedMilestones / totalMilestones) * 100)
        : 0;

  // 11. Project Health & Risk Detection
  const unassignedCount = openTasks.filter(t => {
    const a = (t.assignee || '').trim().toLowerCase();
    return !a || a === 'unassigned';
  }).length;

  const overdueCriticalBugsCount = openTasks.filter(t => {
    const due = (t.due_date || '').slice(0, 10);
    const isTaskOverdue = !!due && due < todayStr;
    const isBug = (t.type || '').toLowerCase() === 'bug';
    const isCrit =
      (t.severity || '').toLowerCase() === 'critical' ||
      (t.priority || '').toLowerCase() === 'urgent';
    return isTaskOverdue && isBug && isCrit;
  }).length;

  const unfinishedSprintTasksCount = activeSprint ? activeSprint.remaining : 0;

  const milestonePercent =
    milestoneList.length > 0
      ? Math.round(milestoneList.reduce((sum, m) => sum + m.percent, 0) / milestoneList.length)
      : 0;

  const teamCapacityPercent =
    teamCapacity.length > 0
      ? Math.round(teamCapacity.reduce((sum, m) => sum + m.utilizationPercent, 0) / teamCapacity.length)
      : 0;

  const overCapacityCount = teamCapacity.filter(m => m.isOverCapacity).length;

  const risks: ProjectHealthRisk[] = [];
  if (overdueCriticalBugsCount > 0) {
    risks.push({
      id: 'risk-critical-bugs',
      severity: 'high',
      category: 'critical_bug',
      title: `${overdueCriticalBugsCount} overdue critical/urgent bug(s)`,
      detail: 'High-severity bugs have passed their target due date and need immediate triage.',
      count: overdueCriticalBugsCount
    });
  }
  if (blockedCount > 0) {
    risks.push({
      id: 'risk-blocked',
      severity: blockedCount >= 3 ? 'high' : 'medium',
      category: 'blocked',
      title: `${blockedCount} blocked task(s)`,
      detail: 'Tasks are waiting on unresolved upstream dependencies.',
      count: blockedCount
    });
  }
  if (unfinishedSprintTasksCount > 0 && activeSprint) {
    risks.push({
      id: 'risk-sprint',
      severity: activeSprint.percent < 50 ? 'high' : 'medium',
      category: 'sprint',
      title: `${unfinishedSprintTasksCount} unfinished task(s) in ${activeSprint.name}`,
      detail: `${activeSprint.completed}/${activeSprint.total} sprint tasks completed (${activeSprint.percent}%).`,
      count: unfinishedSprintTasksCount
    });
  }
  if (overCapacityCount > 0) {
    risks.push({
      id: 'risk-capacity',
      severity: 'medium',
      category: 'capacity',
      title: `${overCapacityCount} team member(s) over capacity`,
      detail: `Average team capacity utilization is ${teamCapacityPercent}%.`,
      count: overCapacityCount
    });
  }
  if (unassignedCount > 0) {
    risks.push({
      id: 'risk-unassigned',
      severity: 'medium',
      category: 'unassigned',
      title: `${unassignedCount} unassigned open task(s)`,
      detail: 'Assign owners to ensure accountability and accurate workload tracking.',
      count: unassignedCount
    });
  }

  let healthScore = 100;
  healthScore -= Math.min(35, overdueCriticalBugsCount * 15);
  healthScore -= Math.min(25, blockedCount * 6);
  healthScore -= Math.min(20, overdueCount * 3);
  healthScore -= Math.min(15, overCapacityCount * 8);
  healthScore = Math.max(0, Math.min(100, healthScore));

  const overall: ProjectHealthStatus =
    healthScore >= 75 ? 'Healthy' : healthScore >= 45 ? 'At Risk' : 'Critical';

  const projectHealth: ProjectHealthSummary = {
    overall,
    score: healthScore,
    progressPercent: releasePercent,
    completedTasks: completedTasks.length,
    totalTasks,
    overdueCount,
    blockedCount,
    unassignedCount,
    sprintPercent: activeSprint ? activeSprint.percent : null,
    milestonePercent,
    teamCapacityPercent,
    overdueCriticalBugsCount,
    unfinishedSprintTasksCount,
    risks
  };

  return {
    projectHealth,
    velocityPoints,
    velocityTasks7d,
    throughputPerWeek,
    avgCycleTimeDays,
    avgLeadTimeDays,
    avgTaskAgeDays,
    oldestOpenTaskDays,
    overdueCount,
    overdueBuckets,
    blockedCount,
    workByAssignee,
    workByType,
    teamCapacity,
    activeSprint,
    milestones: milestoneList,
    releaseProgress: {
      completedMilestones,
      totalMilestones,
      completedTasks: completedTasks.length,
      totalTasks,
      percent: releasePercent
    }
  };
}
