import { describe, it, expect } from 'vitest';
import {
  exportTasksToCsv,
  parseCsvText,
  importTasksFromRows,
  importTasksFromJson,
  exportWorkspaceToJson
} from './portability.util';
import { Task } from '../../models/project.model';

describe('portability.util', () => {
  it('should export tasks to CSV and parse Jira/CSV rows back cleanly', () => {
    const tasks: Task[] = [
      {
        id: 't-1',
        project_id: 'p-1',
        title: 'Fix "quoted", comma bug',
        type: 'bug',
        status: 'In Progress',
        priority: 'urgent',
        assignee: 'Habeeb',
        labels: ['frontend', 'auth'],
        position: 0,
        is_next: false,
        completed: false,
        created_at: '2026-09-01',
        updated_at: '2026-09-02'
      }
    ];
    const csv = exportTasksToCsv(tasks);
    const rows = parseCsvText(csv);
    expect(rows.length).toBe(1);
    expect(rows[0]['Title']).toBe('Fix "quoted", comma bug');

    const jiraRows = [
      { Summary: 'OAuth Login', 'Issue Type': 'Story', Priority: 'Highest', Status: 'In Progress', Assignee: 'Rahul', Labels: 'auth,api' }
    ];
    const imported = importTasksFromRows(jiraRows, 'jira', 'p-1');
    expect(imported[0].title).toBe('OAuth Login');
    expect(imported[0].type).toBe('story');
    expect(imported[0].priority).toBe('urgent');
    expect(imported[0].labels).toEqual(['auth', 'api']);
  });

  it('should import Trello, Jira, Linear, GitHub Issues, and Bilo JSON formats', () => {
    const trello = importTasksFromJson(
      { lists: [{ id: 'l1', name: 'In Progress' }], cards: [{ name: 'Design header', desc: 'Clean paper UI', idList: 'l1', labels: [{ name: 'ui' }] }] },
      'trello',
      'p-1'
    );
    expect(trello.detectedSource).toBe('Trello');
    expect(trello.tasks[0].status).toBe('In Progress');

    const github = importTasksFromJson(
      [{ number: 42, title: 'Fix crash', body: 'Stack trace', state: 'open', labels: [{ name: 'bug' }], assignee: { login: 'habeeb' } }],
      'github',
      'p-1'
    );
    expect(github.detectedSource).toBe('GitHub Issues');
    expect(github.tasks[0].type).toBe('bug');
    expect(github.tasks[0].assignee).toBe('habeeb');

    const linear = importTasksFromJson(
      { nodes: [{ title: 'Ship API v2', state: { name: 'Started' }, priorityLabel: 'High', assignee: { name: 'Anas' } }] },
      'linear',
      'p-1'
    );
    expect(linear.detectedSource).toBe('Linear');
    expect(linear.tasks[0].status).toBe('In Progress');

    const biloJson = JSON.parse(exportWorkspaceToJson({ tasks: [{ id: 'x', project_id: 'p-1', title: 'Bilo Task', type: 'task', status: 'To Do', priority: 'medium', position: 0, is_next: false, completed: false, created_at: '', updated_at: '' }] }));
    const reimported = importTasksFromJson(biloJson, 'json', 'p-2');
    expect(reimported.detectedSource).toBe('Bilo JSON');
    expect(reimported.tasks[0].project_id).toBe('p-2');
  });
});
