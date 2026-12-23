import { describe, it, expect } from 'vitest';
import {
  evaluateAutomationConditions,
  findMatchingAutomationRules,
  formatAutomationRuleSummary,
  BUILT_IN_AUTOMATION_PRESETS
} from './automation-engine.util';
import { Task, AutomationRule } from '../../models/project.model';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    project_id: 'proj-1',
    title: 'Implement OAuth',
    status: 'In Progress',
    priority: 'medium',
    type: 'story',
    completed: false,
    position: 0,
    labels: ['backend', 'auth'],
    assignee: 'Habeeb',
    reporter: 'Rahul',
    created_at: '2026-12-23T00:00:00Z',
    updated_at: '2026-12-23T00:00:00Z',
    ...overrides
  };
}

describe('Automation Engine Utility (WHEN / IF / THEN)', () => {
  it('includes the 3 core built-in presets (Done -> Archive + Notify, Urgent -> Notify Admin, PR Merged -> Done)', () => {
    const keys = BUILT_IN_AUTOMATION_PRESETS.map(p => p.key);
    expect(keys).toEqual(['done_archive_notify', 'urgent_notify_admin', 'pr_merged_done']);
  });

  it('evaluates equals, not_equals, and contains IF conditions accurately', () => {
    const task = makeTask({ status: 'Done', priority: 'urgent', labels: ['security', 'auth'] });

    expect(evaluateAutomationConditions(task, [{ field: 'status', operator: 'equals', value: 'done' }])).toBe(true);
    expect(evaluateAutomationConditions(task, [{ field: 'priority', operator: 'equals', value: 'urgent' }])).toBe(true);
    expect(evaluateAutomationConditions(task, [{ field: 'type', operator: 'not_equals', value: 'bug' }])).toBe(true);
    expect(evaluateAutomationConditions(task, [{ field: 'label', operator: 'contains', value: 'sec' }])).toBe(true);
    expect(evaluateAutomationConditions(task, [{ field: 'priority', operator: 'equals', value: 'low' }])).toBe(false);
  });

  it('matches only enabled rules for the same project, trigger, and conditions', () => {
    const rules: AutomationRule[] = [
      {
        id: 'r1',
        project_id: 'proj-1',
        name: 'Done Archive',
        enabled: true,
        trigger_type: 'status_changed',
        conditions: [{ field: 'status', operator: 'equals', value: 'Done' }],
        actions: [{ type: 'archive_task' }, { type: 'notify_reporter' }],
        run_count: 0,
        created_at: '',
        updated_at: ''
      },
      {
        id: 'r2',
        project_id: 'proj-1',
        name: 'Paused Rule',
        enabled: false,
        trigger_type: 'status_changed',
        conditions: [],
        actions: [{ type: 'notify_admin' }],
        run_count: 0,
        created_at: '',
        updated_at: ''
      },
      {
        id: 'r3',
        project_id: 'proj-other',
        name: 'Other Project Rule',
        enabled: true,
        trigger_type: 'status_changed',
        conditions: [],
        actions: [{ type: 'notify_admin' }],
        run_count: 0,
        created_at: '',
        updated_at: ''
      }
    ];

    const doneTask = makeTask({ status: 'Done' });
    const matches = findMatchingAutomationRules(rules, 'proj-1', 'status_changed', doneTask);
    expect(matches.map(m => m.id)).toEqual(['r1']);

    const todoTask = makeTask({ status: 'To Do' });
    expect(findMatchingAutomationRules(rules, 'proj-1', 'status_changed', todoTask)).toHaveLength(0);
  });

  it('formats human-readable WHEN / IF / THEN summaries', () => {
    const summary = formatAutomationRuleSummary({
      trigger_type: 'priority_changed',
      conditions: [{ field: 'priority', operator: 'equals', value: 'urgent' }],
      actions: [{ type: 'notify_admin' }]
    });
    expect(summary).toContain('WHEN');
    expect(summary).toContain('IF priority = "urgent"');
    expect(summary).toContain('Notify project admin');
  });
});
