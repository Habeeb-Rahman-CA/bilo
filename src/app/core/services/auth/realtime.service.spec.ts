import { describe, it, expect, beforeEach, vi } from 'vitest';
import { signal } from '@angular/core';
import { RealtimeService } from './realtime.service';
import { Task, TaskComment, ProjectActivity } from '../../models/project.model';

describe('RealtimeService', () => {
  let service: RealtimeService;
  let mockTaskService: any;
  let mockProjectService: any;
  let mockSupabase: any;
  let mockAuth: any;

  beforeEach(() => {
    mockTaskService = {
      tasks: signal<Task[]>([
        {
          id: 't-1',
          project_id: '11111111-1111-1111-1111-111111111111',
          title: 'BIL-120 Auth',
          type: 'story',
          status: 'In Progress',
          priority: 'high',
          assignee: 'Habeeb',
          position: 0,
          is_next: false,
          completed: false,
          created_at: '',
          updated_at: ''
        }
      ]),
      taskComments: signal<Record<string, TaskComment[]>>({})
    };
    mockProjectService = {
      activities: signal<ProjectActivity[]>([])
    };
    mockSupabase = {
      isConfigured: false,
      isOnline: () => true,
      supabase: {}
    };
    mockAuth = {
      user: () => ({ id: 'u-1', email: 'habeeb@bilo.app' }),
      userName: () => 'Habeeb'
    };

    service = new RealtimeService(mockSupabase, mockAuth, mockTaskService, mockProjectService);
  });

  it('should apply live task UPDATE, INSERT, and DELETE events immediately', () => {
    service.handleTaskChange({
      eventType: 'UPDATE',
      new: { id: 't-1', status: 'In Review', assignee: 'Rahul' }
    });
    expect(mockTaskService.tasks()[0].status).toBe('In Review');
    expect(mockTaskService.tasks()[0].assignee).toBe('Rahul');

    service.handleTaskChange({
      eventType: 'INSERT',
      new: { id: 't-2', project_id: '11111111-1111-1111-1111-111111111111', title: 'New live task', type: 'task', status: 'To Do', priority: 'medium', position: 1, is_next: false, completed: false, created_at: '', updated_at: '' }
    });
    expect(mockTaskService.tasks().length).toBe(2);

    service.handleTaskChange({ eventType: 'DELETE', old: { id: 't-2' } });
    expect(mockTaskService.tasks().length).toBe(1);
  });

  it('should apply live comment and activity events immediately', () => {
    service.handleCommentChange({
      eventType: 'INSERT',
      new: { id: 'c-1', task_id: 't-1', author_name: 'Rahul', content: 'Looks good!', created_at: '' }
    });
    expect(mockTaskService.taskComments()['t-1']?.length).toBe(1);

    service.handleActivityInsert({
      new: { id: 'a-1', project_id: '11111111-1111-1111-1111-111111111111', action: 'Moved', description: 'BIL-120 moved to In Review', timestamp: '' }
    });
    expect(mockProjectService.activities().length).toBe(1);
  });
});
