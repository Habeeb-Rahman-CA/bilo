import { Injectable, signal } from '@angular/core';
import { SupabaseService } from '../auth/supabase.service';
import { AuthService } from '../auth/auth.service';
import { SavedView, SavedViewFilters, SavedViewGroupBy } from '../../models/project.model';
import { isValidUuid } from '../../utils/ui/uuid.util';

export const BUILTIN_SAVED_VIEWS: SavedView[] = [
  {
    id: 'builtin-open-bugs',
    name: 'Open Bugs',
    isBuiltIn: true,
    filters: { type: 'bug' },
    sort_by: 'priority',
    sort_order: 'desc',
    group_by: 'status',
    created_at: '',
    updated_at: ''
  },
  {
    id: 'builtin-high-priority',
    name: 'High Priority',
    isBuiltIn: true,
    filters: { priority: 'high' },
    sort_by: 'due_date',
    sort_order: 'asc',
    group_by: 'none',
    created_at: '',
    updated_at: ''
  },
  {
    id: 'builtin-overdue',
    name: 'Overdue Tasks',
    isBuiltIn: true,
    filters: { dueDate: 'overdue' },
    sort_by: 'due_date',
    sort_order: 'asc',
    group_by: 'none',
    created_at: '',
    updated_at: ''
  },
  {
    id: 'builtin-unassigned',
    name: 'Unassigned',
    isBuiltIn: true,
    filters: { assignee: 'Unassigned' },
    sort_by: 'created_at',
    sort_order: 'desc',
    group_by: 'none',
    created_at: '',
    updated_at: ''
  }
];

@Injectable({
  providedIn: 'root'
})
export class SavedViewService {
  customViews = signal<SavedView[]>([]);

  constructor(
    private supabaseService: SupabaseService,
    private authService: AuthService
  ) {
    this.loadFromStorage();
    this.loadFromSupabase();
  }

  private getStorageKey(userId: string): string {
    return `bilo_saved_views_${userId}`;
  }

  loadFromStorage() {
    if (typeof localStorage === 'undefined') return;
    const uid = this.authService.user()?.id;
    if (!uid) {
      this.customViews.set([]);
      return;
    }
    try {
      const raw = localStorage.getItem(this.getStorageKey(uid));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.customViews.set(parsed);
        }
      }
    } catch {
      this.customViews.set([]);
    }
  }

  private saveToStorage() {
    if (typeof localStorage === 'undefined') return;
    const uid = this.authService.user()?.id;
    if (!uid) return;
    try {
      localStorage.setItem(this.getStorageKey(uid), JSON.stringify(this.customViews()));
    } catch {}
  }

  async loadFromSupabase(): Promise<void> {
    if (!this.supabaseService.isOnline() || !this.supabaseService.isConfigured) return;
    const uid = this.authService.user()?.id;
    if (!uid) return;

    try {
      const { data, error } = await this.supabaseService.supabase
        .from('saved_views')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        this.customViews.set(data as SavedView[]);
        this.saveToStorage();
      }
    } catch (e) {
      console.warn('[SavedViewService] Could not load saved views:', e);
    }
  }

  getAllViews(projectId?: string | null): SavedView[] {
    const userViews = this.customViews().filter(
      v => !v.project_id || !projectId || v.project_id === projectId
    );
    return [...BUILTIN_SAVED_VIEWS, ...userViews];
  }

  async createSavedView(data: {
    name: string;
    project_id?: string;
    filters: SavedViewFilters;
    sort_by: string;
    sort_order: 'asc' | 'desc';
    group_by: SavedViewGroupBy;
    visible_columns?: string[];
  }): Promise<SavedView | null> {
    const cleanName = (data.name || '').trim();
    if (!cleanName) return null;

    const uid = this.authService.user()?.id;
    const now = new Date().toISOString();
    const newView: SavedView = {
      id: crypto.randomUUID(),
      project_id: data.project_id && isValidUuid(data.project_id) ? data.project_id : undefined,
      user_id: uid,
      name: cleanName,
      filters: { ...data.filters },
      sort_by: data.sort_by || 'created_at',
      sort_order: data.sort_order || 'desc',
      group_by: data.group_by || 'none',
      visible_columns: data.visible_columns || [],
      created_at: now,
      updated_at: now
    };

    this.customViews.update(list => [newView, ...list]);
    this.saveToStorage();

    if (uid && this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        const { error } = await this.supabaseService.supabase
          .from('saved_views')
          .upsert([newView]);
        if (error) {
          console.error('[SavedViewService] Failed to save view in Supabase:', error.message);
        }
      } catch (e) {
        console.error('[SavedViewService] Exception saving view:', e);
      }
    }

    return newView;
  }

  async deleteSavedView(id: string): Promise<boolean> {
    if (!id || id.startsWith('builtin-')) return false;
    this.customViews.update(list => list.filter(v => v.id !== id));
    this.saveToStorage();

    if (this.supabaseService.isOnline() && this.supabaseService.isConfigured) {
      try {
        await this.supabaseService.supabase.from('saved_views').delete().eq('id', id);
      } catch (e) {
        console.error('[SavedViewService] Exception deleting saved view:', e);
      }
    }
    return true;
  }

  resetState() {
    const uid = this.authService.user()?.id;
    if (uid && typeof localStorage !== 'undefined') {
      localStorage.removeItem(this.getStorageKey(uid));
    }
    this.customViews.set([]);
  }
}
