import { Injectable, signal, OnDestroy } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';
import { TaskService } from '../project/task.service';
import { ProjectService } from '../project/project.service';
import { Task, TaskComment, ProjectActivity } from '../../models/project.model';
import { isValidUuid } from '../../utils/ui/uuid.util';

export interface OnlinePresenceMember {
  userId: string;
  name: string;
  email?: string;
  initials: string;
  activeWorkspace?: string;
  onlineAt: string;
}

@Injectable({
  providedIn: 'root'
})
export class RealtimeService implements OnDestroy {
  isConnected = signal<boolean>(false);
  onlineMembers = signal<OnlinePresenceMember[]>([]);
  activeChannelProjectId = signal<string | null>(null);

  private channel: RealtimeChannel | null = null;

  constructor(
    private supabaseService: SupabaseService,
    private authService: AuthService,
    private taskService: TaskService,
    private projectService: ProjectService
  ) {}

  connectToProject(projectId: string | null | undefined, activeWorkspace: string = '01 TODAY') {
    if (!projectId || !isValidUuid(projectId)) {
      this.disconnect();
      return;
    }

    if (this.activeChannelProjectId() === projectId && this.channel) {
      this.trackCurrentUserPresence(activeWorkspace);
      return;
    }

    this.disconnect();

    if (!this.supabaseService.isConfigured || !this.supabaseService.isOnline()) return;
    const sb = this.supabaseService.supabase;
    if (!sb || typeof sb.channel !== 'function') return;

    const currentUser = this.authService.user();
    if (!currentUser?.id) return;

    this.activeChannelProjectId.set(projectId);

    const channel = sb.channel(`bilo-project-${projectId}`, {
      config: {
        presence: { key: currentUser.id }
      }
    });

    // 1. Live Task Updates (INSERT / UPDATE / DELETE — status moves, assignments, edits)
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'tasks', filter: `project_id=eq.${projectId}` },
      (payload: any) => this.handleTaskChange(payload)
    );

    // 2. Live Comments (INSERT / UPDATE / DELETE)
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'task_comments' },
      (payload: any) => this.handleCommentChange(payload)
    );

    // 3. Live Project Activity Feed (INSERT)
    channel.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'project_activities', filter: `project_id=eq.${projectId}` },
      (payload: any) => this.handleActivityInsert(payload)
    );

    // 4. Online Members / Presence
    channel.on('presence', { event: 'sync' }, () => {
      this.syncPresenceState();
    });

    channel.subscribe(async (status: string) => {
      if (status === 'SUBSCRIBED') {
        this.isConnected.set(true);
        await this.trackCurrentUserPresence(activeWorkspace);
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        this.isConnected.set(false);
      }
    });

    this.channel = channel;
  }

  async trackCurrentUserPresence(activeWorkspace: string = '01 TODAY') {
    if (!this.channel) return;
    const user = this.authService.user();
    if (!user?.id) return;
    const name = this.authService.userName() || user.email?.split('@')[0] || 'User';
    const initials = name
      .split(/\s+/)
      .map((p: string) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

    try {
      await this.channel.track({
        userId: user.id,
        name,
        email: user.email || '',
        initials: initials || 'U',
        activeWorkspace,
        onlineAt: new Date().toISOString()
      });
    } catch (e) {
      console.warn('[RealtimeService] Presence track warning:', e);
    }
  }

  private syncPresenceState() {
    if (!this.channel || typeof this.channel.presenceState !== 'function') return;
    const state = this.channel.presenceState();
    const membersMap = new Map<string, OnlinePresenceMember>();

    for (const key of Object.keys(state || {})) {
      const presences = state[key] as any[];
      if (Array.isArray(presences) && presences.length > 0) {
        const latest = presences[presences.length - 1];
        if (latest?.userId) {
          membersMap.set(latest.userId, {
            userId: latest.userId,
            name: latest.name || 'User',
            email: latest.email,
            initials: latest.initials || 'U',
            activeWorkspace: latest.activeWorkspace,
            onlineAt: latest.onlineAt || new Date().toISOString()
          });
        }
      }
    }

    this.onlineMembers.set(Array.from(membersMap.values()));
  }

  handleTaskChange(payload: any) {
    if (!payload) return;
    const eventType = payload.eventType;

    if (eventType === 'INSERT' && payload.new) {
      const incoming = payload.new as Task;
      this.taskService.tasks.update(list => {
        if (list.some(t => t.id === incoming.id)) {
          return list.map(t => (t.id === incoming.id ? { ...t, ...incoming } : t));
        }
        return [incoming, ...list];
      });
    } else if (eventType === 'UPDATE' && payload.new) {
      const incoming = payload.new as Task;
      this.taskService.tasks.update(list =>
        list.map(t => (t.id === incoming.id ? { ...t, ...incoming } : t))
      );
    } else if (eventType === 'DELETE' && payload.old?.id) {
      const deletedId = payload.old.id;
      this.taskService.tasks.update(list => list.filter(t => t.id !== deletedId));
    }
  }

  handleCommentChange(payload: any) {
    if (!payload) return;
    const eventType = payload.eventType;

    if (eventType === 'INSERT' && payload.new) {
      const comm = payload.new as TaskComment;
      if (!comm.task_id) return;
      this.taskService.taskComments.update(map => {
        const existing = map[comm.task_id] || [];
        if (existing.some(c => c.id === comm.id)) return map;
        return { ...map, [comm.task_id]: [...existing, comm] };
      });
    } else if (eventType === 'UPDATE' && payload.new) {
      const comm = payload.new as TaskComment;
      if (!comm.task_id) return;
      this.taskService.taskComments.update(map => {
        const existing = map[comm.task_id] || [];
        return { ...map, [comm.task_id]: existing.map(c => (c.id === comm.id ? { ...c, ...comm } : c)) };
      });
    } else if (eventType === 'DELETE' && payload.old?.id) {
      const delId = payload.old.id;
      this.taskService.taskComments.update(map => {
        const next: Record<string, TaskComment[]> = {};
        for (const tid of Object.keys(map)) {
          next[tid] = map[tid].filter(c => c.id !== delId);
        }
        return next;
      });
    }
  }

  handleActivityInsert(payload: any) {
    if (!payload?.new) return;
    const act = payload.new as ProjectActivity;
    this.projectService.activities.update(list => {
      if (list.some(a => a.id === act.id)) return list;
      return [act, ...list];
    });
  }

  disconnect() {
    if (this.channel && this.supabaseService.supabase && typeof this.supabaseService.supabase.removeChannel === 'function') {
      try {
        this.supabaseService.supabase.removeChannel(this.channel);
      } catch {}
    }
    this.channel = null;
    this.isConnected.set(false);
    this.activeChannelProjectId.set(null);
    this.onlineMembers.set([]);
  }

  ngOnDestroy() {
    this.disconnect();
  }
}
