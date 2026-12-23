import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PlanningService } from './planning.service';
import { Task } from '../../models/project.model';

function makeSupabase(online = false, configured = false) {
  const chain: any = {
    select: vi.fn().mockReturnThis(),
    order: vi.fn().mockResolvedValue({ data: [], error: null }),
    upsert: vi.fn().mockResolvedValue({ data: null, error: null }),
    update: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    eq: vi.fn().mockResolvedValue({ data: null, error: null })
  };
  return {
    isConfigured: configured,
    isOnline: () => online,
    chain,
    supabase: {
      from: vi.fn().mockReturnValue(chain)
    }
  };
}

describe('PlanningService', () => {
  let service: PlanningService;
  let mockSupabase: any;
  let mockAuth: any;
  let mockProject: any;
  let mockTasks: Task[];
  let mockInjector: any;

  const projId = '11111111-1111-1111-1111-111111111111';

  beforeEach(() => {
    localStorage.clear();
    mockTasks = [];
    mockSupabase = makeSupabase(false, false);
    mockAuth = { user: () => ({ id: 'user-1', email: 'dev@bilo.app' }) };
    mockProject = {
      activeProject: () => ({ id: projId, name: 'Bilo' }),
      projects: () => [{ id: projId, name: 'Bilo' }],
      logActivity: vi.fn()
    };
    mockInjector = {
      get: vi.fn(() => ({
        tasks: () => mockTasks,
        updateTask: vi.fn()
      }))
    };

    service = new PlanningService(mockSupabase, mockAuth, mockProject, mockInjector);
  });

  it('should create, update, and delete project goals', async () => {
    const goal = await service.createGoal({
      title: 'Launch v2.0',
      description: 'Ship planning module',
      status: 'in_progress',
      target_date: '2026-12-31'
    });

    expect(goal.title).toBe('Launch v2.0');
    expect(service.getGoalsForProject(projId).length).toBe(1);

    const updated = await service.updateGoal(goal.id, { status: 'achieved' });
    expect(updated?.status).toBe('achieved');

    const deleted = await service.deleteGoal(goal.id);
    expect(deleted).toBe(true);
    expect(service.getGoalsForProject(projId).length).toBe(0);
  });

  it('should create milestones linked to a goal and unlink when goal is deleted', async () => {
    const goal = await service.createGoal({ title: 'Q4 Growth' });
    const ms = await service.createMilestone({
      title: 'Beta Release',
      goal_id: goal.id,
      owner: 'Habeebu',
      start_date: '2026-10-01',
      target_date: '2026-11-01',
      status: 'active'
    });

    expect(service.getMilestonesForGoal(goal.id).length).toBe(1);
    expect(ms.goal_id).toBe(goal.id);
    expect(ms.owner).toBe('Habeebu');

    await service.deleteGoal(goal.id);
    expect(service.getMilestoneById(ms.id)?.goal_id).toBeUndefined();
  });

  it('should roll up progress from direct tasks and epic child tasks into milestones and goals', async () => {
    const goal = await service.createGoal({ title: 'Core Platform' });
    const ms = await service.createMilestone({ title: 'M1 Foundation', goal_id: goal.id });

    mockTasks = [
      {
        id: 'epic-1',
        project_id: projId,
        milestone_id: ms.id,
        title: 'Planning Epic',
        type: 'epic',
        status: 'In Progress',
        priority: 'high',
        position: 0,
        is_next: false,
        completed: false,
        created_at: '',
        updated_at: ''
      },
      {
        id: 'story-1',
        project_id: projId,
        parent_id: 'epic-1',
        title: 'Build Goals UI',
        type: 'story',
        status: 'Done',
        priority: 'medium',
        position: 1,
        is_next: false,
        completed: true,
        created_at: '',
        updated_at: ''
      },
      {
        id: 'task-1',
        project_id: projId,
        milestone_id: ms.id,
        title: 'SQL Migration',
        type: 'task',
        status: 'Done',
        priority: 'high',
        position: 2,
        is_next: false,
        completed: true,
        created_at: '',
        updated_at: ''
      }
    ];

    const msProgress = service.getMilestoneProgress(ms.id);
    expect(msProgress.total).toBe(3); // epic-1 + story-1 (child of epic-1) + task-1
    expect(msProgress.completed).toBe(2);
    expect(msProgress.percent).toBe(67);

    const goalProgress = service.getGoalProgress(goal.id);
    expect(goalProgress.totalMilestones).toBe(1);
    expect(goalProgress.totalTasks).toBe(3);
    expect(goalProgress.completedTasks).toBe(2);
    expect(goalProgress.percent).toBe(67);
  });

  it('should persist goals and milestones directly to Supabase when online and configured', async () => {
    const onlineSb = makeSupabase(true, true);
    const svc = new PlanningService(onlineSb, mockAuth, mockProject, mockInjector);

    await svc.createGoal({ title: 'Cloud Goal', project_id: projId });
    expect(onlineSb.supabase.from).toHaveBeenCalledWith('project_goals');
    expect(onlineSb.chain.upsert).toHaveBeenCalled();

    await svc.createMilestone({ title: 'Cloud Milestone', project_id: projId });
    expect(onlineSb.supabase.from).toHaveBeenCalledWith('project_milestones');
    expect(onlineSb.chain.upsert).toHaveBeenCalled();
  });

  it('should create, start, track progress, and end a sprint carrying over unfinished tasks', async () => {
    const updateTaskSpy = vi.fn(async (id: string, updates: Partial<Task>) => {
      mockTasks = mockTasks.map(t => (t.id === id ? { ...t, ...updates } : t));
    });
    mockInjector.get = vi.fn(() => ({
      tasks: () => mockTasks,
      updateTask: updateTaskSpy
    }));

    const sprint1 = await service.createSprint({
      name: 'Sprint 12',
      goal: 'Ship planning features',
      start_date: '2026-09-21',
      end_date: '2026-10-04'
    });
    const sprint2 = await service.createSprint({ name: 'Sprint 13' });

    await service.startSprint(sprint1.id);
    expect(service.getSprintById(sprint1.id)?.status).toBe('active');

    mockTasks = [
      { id: 't1', project_id: projId, sprint_id: sprint1.id, title: 'Done task', type: 'task', status: 'Done', priority: 'medium', position: 0, is_next: false, completed: true, created_at: '', updated_at: '' },
      { id: 't2', project_id: projId, sprint_id: sprint1.id, title: 'Open task', type: 'task', status: 'In Progress', priority: 'high', position: 1, is_next: false, completed: false, created_at: '', updated_at: '' }
    ];

    const prog = service.getSprintProgress(sprint1.id);
    expect(prog).toEqual({ total: 2, completed: 1, remaining: 1, percent: 50 });

    const { sprint, carriedCount } = await service.endSprint(sprint1.id, sprint2.id);
    expect(sprint?.status).toBe('completed');
    expect(carriedCount).toBe(1);
    expect(updateTaskSpy).toHaveBeenCalledWith('t2', { sprint_id: sprint2.id });
  });

  it('should compute goal progress from measurable objectives', async () => {
    const goal = await service.createGoal({ title: 'Launch v2.0' });
    const o1 = await service.addGoalObjective(goal.id, '95% test coverage');
    await service.addGoalObjective(goal.id, 'GitHub integration');
    const o3 = await service.addGoalObjective(goal.id, 'Team collaboration');
    await service.addGoalObjective(goal.id, 'Mobile PWA');

    await service.toggleGoalObjective(goal.id, o1!.id);
    await service.toggleGoalObjective(goal.id, o3!.id);

    const prog = service.getGoalProgress(goal.id);
    expect(prog.percent).toBe(50);
  });

  it('should create releases, track progress, generate release notes, and publish to history', async () => {
    const rel = await service.createRelease({
      name: 'Release v1.2.0',
      status: 'in_progress',
      target_date: '2026-10-15'
    });

    mockTasks = [
      { id: 't-102', project_id: projId, release_id: rel.id, title: 'OAuth Login', type: 'story', status: 'Done', priority: 'high', position: 0, is_next: false, completed: true, created_at: '', updated_at: '' },
      { id: 't-108', project_id: projId, release_id: rel.id, title: 'Fix token refresh', type: 'bug', status: 'In Progress', priority: 'urgent', position: 1, is_next: false, completed: false, created_at: '', updated_at: '' }
    ];

    expect(service.getReleaseProgress(rel.id)).toEqual({ completed: 1, total: 2, percent: 50 });
    const notes = service.generateReleaseNotes(rel.id);
    expect(notes).toContain('OAuth Login');
    expect(notes).toContain('Fix token refresh');

    const published = await service.publishRelease(rel.id);
    expect(published?.status).toBe('released');
    expect(published?.released_at).toBeDefined();
  });
});
