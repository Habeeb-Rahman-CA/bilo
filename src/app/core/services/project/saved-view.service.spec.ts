import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SavedViewService, BUILTIN_SAVED_VIEWS } from './saved-view.service';

describe('SavedViewService', () => {
  let service: SavedViewService;
  let mockSupabase: any;
  let mockAuth: any;

  beforeEach(() => {
    localStorage.clear();
    mockSupabase = {
      isConfigured: false,
      isOnline: () => false,
      supabase: { from: vi.fn() }
    };
    mockAuth = { user: () => ({ id: 'u-1', email: 'dev@bilo.app' }) };
    service = new SavedViewService(mockSupabase, mockAuth);
  });

  it('should include built-in views (Open Bugs, High Priority, Overdue Tasks, Unassigned)', () => {
    const views = service.getAllViews();
    expect(views.length).toBe(BUILTIN_SAVED_VIEWS.length);
    expect(views.some(v => v.name === 'Open Bugs')).toBe(true);
    expect(views.some(v => v.name === 'High Priority')).toBe(true);
    expect(views.some(v => v.name === 'Overdue Tasks')).toBe(true);
    expect(views.some(v => v.name === 'Unassigned')).toBe(true);
  });

  it('should create and delete custom saved views with filters, sort, and grouping', async () => {
    const created = await service.createSavedView({
      name: 'Frontend Tasks',
      filters: { label: 'frontend', type: 'task' },
      sort_by: 'priority',
      sort_order: 'desc',
      group_by: 'status',
      visible_columns: ['key', 'title', 'status', 'priority']
    });

    expect(created).not.toBeNull();
    expect(created?.name).toBe('Frontend Tasks');
    expect(service.getAllViews().some(v => v.id === created?.id)).toBe(true);

    const deleted = await service.deleteSavedView(created!.id);
    expect(deleted).toBe(true);
    expect(service.getAllViews().some(v => v.id === created?.id)).toBe(false);
  });
});
