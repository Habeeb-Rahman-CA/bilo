import { describe, it, expect } from 'vitest';
import { parseTaskQuery, matchesTaskQuery } from './task-query.util';
import { Task } from '../../models/project.model';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't-1',
    project_id: 'p-1',
    title: 'Fix login OAuth bug',
    description: 'Token refresh fails on Safari',
    type: 'bug',
    status: 'In Progress',
    priority: 'urgent',
    assignee: 'Habeebu',
    labels: ['frontend', 'auth'],
    due_date: '2026-09-25',
    position: 0,
    is_next: false,
    completed: false,
    created_at: '',
    updated_at: '',
    ...overrides
  };
}

describe('task-query.util', () => {
  it('should parse complex structured queries with quoted values and date comparisons', () => {
    const q = parseTaskQuery('assignee:me priority:urgent status:"In Progress" type:bug label:frontend due:<2026-10-01 login');
    expect(q.hasOperators).toBe(true);
    expect(q.assignees).toEqual(['me']);
    expect(q.priorities).toEqual(['urgent']);
    expect(q.statuses).toEqual(['in progress']);
    expect(q.types).toEqual(['bug']);
    expect(q.labels).toEqual(['frontend']);
    expect(q.dueFilters).toEqual([{ op: '<', date: '2026-10-01' }]);
    expect(q.textTokens).toEqual(['login']);
  });

  it('should match tasks using assignee:me, hyphenated status:in-progress, label, priority, and due:<date', () => {
    const task = makeTask();
    const q = parseTaskQuery('assignee:me status:in-progress priority:urgent type:bug label:frontend due:<2026-10-01');
    expect(matchesTaskQuery(task, q, { currentUserNames: ['Habeebu', 'dev@bilo.app'] })).toBe(true);

    const qWrongDate = parseTaskQuery('due:<2026-09-20');
    expect(matchesTaskQuery(task, qWrongDate)).toBe(false);

    const qWrongPriority = parseTaskQuery('priority:low');
    expect(matchesTaskQuery(task, qWrongPriority)).toBe(false);
  });
});
