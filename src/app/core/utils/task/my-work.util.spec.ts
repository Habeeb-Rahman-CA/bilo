import { describe, it, expect } from 'vitest';
import { buildMyWorkBuckets, isTaskAssignedToUser } from './my-work.util';
import { Task } from '../../models/project.model';

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: crypto.randomUUID(),
    project_id: 'proj-1',
    title: 'Sample Task',
    status: 'To Do',
    priority: 'medium',
    type: 'task',
    completed: false,
    position: 0,
    assignee: 'Habeeb',
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-22T00:00:00Z',
    ...overrides
  };
}

describe('My Work Personal Execution Utility', () => {
  const identity = { id: 'u-1', email: 'habeeb@bilo.app', name: 'Habeeb' };
  const todayStr = '2026-12-23';
  const nowMs = new Date('2026-12-23T12:00:00Z').getTime();

  it('matches tasks assigned to the current user by name, email, id, or self', () => {
    expect(isTaskAssignedToUser(makeTask({ assignee: 'Habeeb' }), identity)).toBe(true);
    expect(isTaskAssignedToUser(makeTask({ assignee: 'habeeb@bilo.app' }), identity)).toBe(true);
    expect(isTaskAssignedToUser(makeTask({ assignee: 'Self' }), identity)).toBe(true);
    expect(isTaskAssignedToUser(makeTask({ assignee: 'Rahul' }), identity)).toBe(false);
    expect(isTaskAssignedToUser(makeTask({ assignee: 'Unassigned' }), identity)).toBe(false);
  });

  it('groups tasks across accessible projects into Today, In Progress, Up Next, Overdue, Urgent/Blocked, and Recently Completed', () => {
    const tToday = makeTask({ id: 't-today', project_id: 'proj-1', title: 'Auth', due_date: '2026-12-23', status: 'To Do' });
    const tInProg = makeTask({ id: 't-prog', project_id: 'proj-2', title: 'Dashboard', status: 'In Progress', priority: 'urgent' });
    const tUpNext = makeTask({ id: 't-next', project_id: 'proj-1', title: 'Notifications', status: 'To Do', due_date: '2026-12-28' });
    const tOverdue = makeTask({ id: 't-over', project_id: 'proj-2', title: 'API refactoring', status: 'To Do', due_date: '2026-12-20' });
    const tBlocked = makeTask({ id: 't-blk', project_id: 'proj-1', title: 'Blocked task', status: 'To Do' });
    const tDone = makeTask({ id: 't-done', project_id: 'proj-1', title: 'Login UI', status: 'Done', completed: true, updated_at: '2026-12-22T10:00:00Z' });
    const tTrashed = makeTask({ id: 't-trash', project_id: 'proj-1', title: 'Deleted', deleted_at: '2026-12-22T00:00:00Z' });
    const tOtherUser = makeTask({ id: 't-other', project_id: 'proj-1', title: 'Other Dev', assignee: 'Anas' });
    const tInaccessible = makeTask({ id: 't-secret', project_id: 'proj-999', title: 'Secret' });

    const buckets = buildMyWorkBuckets(
      [tToday, tInProg, tUpNext, tOverdue, tBlocked, tDone, tTrashed, tOtherUser, tInaccessible],
      new Set(['proj-1', 'proj-2']),
      new Set(['t-blk']),
      identity,
      { scope: 'mine', todayStr, nowMs }
    );

    expect(buckets.dueToday.map(t => t.id)).toEqual(['t-today']);
    expect(buckets.inProgress.map(t => t.id)).toEqual(['t-prog']);
    expect(buckets.upNext.map(t => t.id)).toEqual(['t-next', 't-blk']);
    expect(buckets.overdue.map(t => t.id)).toEqual(['t-over']);
    expect(buckets.urgentOrBlocked.map(t => t.id)).toEqual(['t-prog', 't-blk']);
    expect(buckets.recentlyCompleted.map(t => t.id)).toEqual(['t-done']);
    expect(buckets.projectCount).toBe(2);
    expect(buckets.totalActiveCount).toBe(5);
  });
});
