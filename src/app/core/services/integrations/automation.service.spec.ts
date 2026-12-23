import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AutomationService } from './automation.service';
import { TaskService } from '../project/task.service';
import { PushNotificationService } from '../platform/push-notification.service';
import { ProjectService } from '../project/project.service';
import { Task } from '../../models/project.model';

describe('AutomationService', () => {
  let service: AutomationService;
  let mockTaskService: any;
  let mockPushService: any;
  let mockProjectService: any;

  beforeEach(() => {
    localStorage.clear();
    mockTaskService = {
      updateTask: vi.fn().mockResolvedValue(null)
    };
    mockPushService = {
      sendNotification: vi.fn().mockResolvedValue(true)
    };
    mockProjectService = {
      logActivity: vi.fn()
    };

    const mockSupabase: any = {
      isConfigured: false,
      isOnline: () => true,
      supabase: {
        from: vi.fn().mockReturnValue({
          insert: vi.fn().mockResolvedValue({ error: null }),
          update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }),
          delete: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) })
        })
      }
    };
    const mockAuth: any = { user: () => ({ id: 'u-1', email: 'dev@bilo.app' }) };
    const mockInjector: any = {
      get: vi.fn((token: any) => {
        if (token === TaskService) return mockTaskService;
        if (token === PushNotificationService) return mockPushService;
        if (token === ProjectService) return mockProjectService;
        return null;
      })
    };

    service = new AutomationService(mockSupabase, mockAuth, mockInjector);
  });

  it('installs preset and executes WHEN Done -> Archive + Notify Reporter', async () => {
    const rule = await service.installPreset('proj-1', 'done_archive_notify');
    expect(rule).not.toBeNull();
    expect(service.getRulesForProject('proj-1')).toHaveLength(1);

    const task: Task = {
      id: 't-1',
      project_id: 'proj-1',
      title: 'Release v2.0',
      status: 'Done',
      priority: 'high',
      type: 'story',
      completed: true,
      position: 0,
      reporter: 'Rahul',
      labels: [],
      created_at: '',
      updated_at: ''
    };

    const logs = await service.evaluateTrigger('status_changed', task);
    expect(logs).toHaveLength(1);
    expect(mockTaskService.updateTask).toHaveBeenCalledWith(
      't-1',
      expect.objectContaining({ completed: true, status: 'Done', labels: ['archived'] })
    );
    expect(mockPushService.sendNotification).toHaveBeenCalledTimes(1);
    expect(service.getRulesForProject('proj-1')[0].run_count).toBe(1);
  });

  it('executes WHEN PR merged -> Move task to Done', async () => {
    await service.installPreset('proj-1', 'pr_merged_done');
    const task: Task = {
      id: 't-2',
      project_id: 'proj-1',
      title: 'Fix login bug',
      status: 'In Review',
      priority: 'medium',
      type: 'bug',
      completed: false,
      position: 0,
      created_at: '',
      updated_at: ''
    };

    const logs = await service.evaluateTrigger('pr_merged', task);
    expect(logs).toHaveLength(1);
    expect(mockTaskService.updateTask).toHaveBeenCalledWith('t-2', { status: 'Done', completed: true });
  });

  it('toggles and deletes rules cleanly', async () => {
    const rule = await service.installPreset('proj-1', 'urgent_notify_admin');
    await service.toggleRule(rule!.id, false);
    expect(service.getRulesForProject('proj-1')[0].enabled).toBe(false);

    await service.deleteRule(rule!.id);
    expect(service.getRulesForProject('proj-1')).toHaveLength(0);
  });
});
