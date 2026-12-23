import { describe, it, expect } from 'vitest';
import { computeProjectAnalytics } from './analytics.util';
import { Task, ProjectMilestone, ProjectSprint } from '../../models/project.model';

describe('analytics.util', () => {
  it('should compute velocity, cycle time, lead time, aging, overdue, blocked, sprint, milestone, and release metrics', () => {
    const now = new Date('2026-10-10T12:00:00Z').getTime();
    const tasks: Task[] = [
      {
        id: 't-1',
        project_id: 'p-1',
        milestone_id: 'm-1',
        sprint_id: 's-1',
        title: 'Done Story',
        type: 'story',
        status: 'Done',
        priority: 'high',
        assignee: 'Habeeb',
        story_points: 5,
        start_date: '2026-10-06',
        created_at: '2026-10-04T12:00:00Z',
        updated_at: '2026-10-08T12:00:00Z',
        position: 0,
        is_next: false,
        completed: true
      },
      {
        id: 't-2',
        project_id: 'p-1',
        milestone_id: 'm-1',
        sprint_id: 's-1',
        title: 'Blocked Overdue Bug',
        type: 'bug',
        status: 'In Progress',
        priority: 'urgent',
        assignee: 'Rahul',
        estimated_hours: 48,
        due_date: '2026-10-05',
        created_at: '2026-10-01T12:00:00Z',
        updated_at: '2026-10-09T12:00:00Z',
        position: 1,
        is_next: false,
        completed: false
      }
    ];

    const milestones: ProjectMilestone[] = [
      { id: 'm-1', project_id: 'p-1', title: 'v2.0 Beta', status: 'active', color: '#8b5cf6', position: 0, created_at: '', updated_at: '' }
    ];
    const sprints: ProjectSprint[] = [
      { id: 's-1', project_id: 'p-1', name: 'Sprint 12', status: 'active', created_at: '', updated_at: '' }
    ];

    const result = computeProjectAnalytics(tasks, milestones, sprints, new Set(['t-2']), now, 40);

    expect(result.velocityPoints).toBe(5);
    expect(result.velocityTasks7d).toBe(1);
    expect(result.avgLeadTimeDays).toBe(4);
    expect(result.avgCycleTimeDays).toBeGreaterThan(0);
    expect(result.overdueCount).toBe(1);
    expect(result.overdueBuckets.d4to7).toBe(1);
    expect(result.blockedCount).toBe(1);
    expect(result.oldestOpenTaskDays).toBe(9);
    expect(result.activeSprint?.percent).toBe(50);
    expect(result.milestones[0].percent).toBe(50);
    expect(result.releaseProgress.percent).toBe(50);
    expect(result.teamCapacity.length).toBe(1);
    expect(result.teamCapacity[0].name).toBe('Rahul');
    expect(result.teamCapacity[0].estimatedHours).toBe(48);
    expect(result.teamCapacity[0].utilizationPercent).toBe(120);
    expect(result.teamCapacity[0].isOverCapacity).toBe(true);

    // Project Health & Risks assertions
    expect(result.projectHealth.completedTasks).toBe(1);
    expect(result.projectHealth.totalTasks).toBe(2);
    expect(result.projectHealth.progressPercent).toBe(50);
    expect(result.projectHealth.overdueCount).toBe(1);
    expect(result.projectHealth.blockedCount).toBe(1);
    expect(result.projectHealth.sprintPercent).toBe(50);
    expect(result.projectHealth.milestonePercent).toBe(50);
    expect(result.projectHealth.teamCapacityPercent).toBe(120);
    expect(result.projectHealth.overdueCriticalBugsCount).toBe(1);
    expect(result.projectHealth.unfinishedSprintTasksCount).toBe(1);
    expect(result.projectHealth.overall).toBe('At Risk');
    const riskCategories = result.projectHealth.risks.map(r => r.category);
    expect(riskCategories).toContain('critical_bug');
    expect(riskCategories).toContain('blocked');
    expect(riskCategories).toContain('sprint');
    expect(riskCategories).toContain('capacity');
  });
});
