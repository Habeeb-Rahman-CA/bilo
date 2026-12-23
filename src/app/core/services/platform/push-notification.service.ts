import { Injectable, signal, computed } from '@angular/core';
import { ToastService } from '../ui/toast.service';
import { urlBase64ToUint8Array } from '../../utils/ui/pwa-deeplink.util';

export type NotificationEventType =
  | 'test'
  | 'reminder'
  | 'created'
  | 'completed'
  | 'status_change'
  | 'priority_change'
  | 'task_assigned'
  | 'mention'
  | 'due_tomorrow'
  | 'overdue'
  | 'comment_added'
  | 'comment_reply'
  | 'task_blocked'
  | 'sprint_started'
  | 'sprint_ending'
  | 'milestone_completed'
  | 'project_added'
  | 'system';

export interface NotificationChannels {
  push: boolean;
  inApp: boolean;
  email: boolean;
}

export interface PushNotificationLog {
  id: string;
  title: string;
  body: string;
  time: string;
  type: NotificationEventType;
  read?: boolean;
  channels?: ('push' | 'in_app' | 'email')[];
}

export const DEFAULT_EVENT_PREFS: Record<NotificationEventType, boolean> = {
  test: true,
  reminder: true,
  created: true,
  completed: true,
  status_change: true,
  priority_change: true,
  task_assigned: true,
  mention: true,
  due_tomorrow: true,
  overdue: true,
  comment_added: true,
  comment_reply: true,
  task_blocked: true,
  sprint_started: true,
  sprint_ending: true,
  milestone_completed: true,
  project_added: true,
  system: true
};

@Injectable({
  providedIn: 'root'
})
export class PushNotificationService {
  permissionStatus = signal<'default' | 'granted' | 'denied' | 'unsupported'>('default');
  isSupported = computed(() => this.permissionStatus() !== 'unsupported');
  isSubscribed = signal<boolean>(false);
  notificationsEnabled = signal<boolean>(false);
  vapidPublicKey = signal<string>(
    typeof localStorage !== 'undefined' ? (localStorage.getItem('bilo_vapid_public_key') || '') : ''
  );
  pushSubscription = signal<PushSubscription | null>(null);
  
  // Custom Notification Toggles
  notifyOnTaskCreate = signal<boolean>(true);
  notifyOnStatusChange = signal<boolean>(true);
  channels = signal<NotificationChannels>({ push: true, inApp: true, email: false });
  eventPreferences = signal<Record<NotificationEventType, boolean>>({ ...DEFAULT_EVENT_PREFS });

  toastMessage = signal<string | null>(null);
  notificationHistory = signal<PushNotificationLog[]>([]);
  unreadCount = computed(() => this.notificationHistory().filter(n => !n.read).length);

  private swRegistration: ServiceWorkerRegistration | null = null;

  private currentUserId: string | null = null;

  constructor(private toastService: ToastService) {
    this.init();
  }

  getHistoryStorageKey(userId?: string | null): string {
    const uid = userId !== undefined ? userId : this.currentUserId;
    return uid ? `bilo_notification_history_${uid}` : 'bilo_notification_history';
  }

  loadHistoryFromStorage(userId?: string | null) {
    this.currentUserId = userId || null;
    const key = this.getHistoryStorageKey(userId);
    const storedHistory = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (storedHistory) {
      try {
        this.notificationHistory.set(JSON.parse(storedHistory));
        return;
      } catch (e) {
        console.error('[bilo Push] Error reading notification history:', e);
      }
    }
    this.notificationHistory.set([]);
  }

  resetState() {
    this.currentUserId = null;
    this.notificationHistory.set([]);
  }

  async init() {
    // 1. Check Browser Notification API Support
    if (!('Notification' in window)) {
      this.permissionStatus.set('unsupported');
      console.warn('[bilo Push] Browser does not support Desktop Notifications.');
      return;
    }

    this.permissionStatus.set(Notification.permission);

    // 2. Load stored user preferences
    const storedEnabled = localStorage.getItem('bilo_push_enabled');
    if (storedEnabled !== null) {
      this.notificationsEnabled.set(storedEnabled === 'true' && Notification.permission === 'granted');
    } else if (Notification.permission === 'granted') {
      this.notificationsEnabled.set(true);
    }

    const storedCreate = localStorage.getItem('bilo_notify_task_create');
    if (storedCreate !== null) this.notifyOnTaskCreate.set(storedCreate === 'true');

    const storedStatus = localStorage.getItem('bilo_notify_status_change');
    if (storedStatus !== null) this.notifyOnStatusChange.set(storedStatus === 'true');

    // 3. Load stored notification history
    this.loadHistoryFromStorage();

    // 4. Attach Service Worker registration if active
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.ready;
        this.swRegistration = reg;

        // Check if there is an active push subscription
        if (reg.pushManager) {
          const sub = await reg.pushManager.getSubscription();
          this.isSubscribed.set(!!sub);
        }
      } catch (e) {
        console.warn('[bilo Push] Service worker not ready for push subscription check:', e);
      }
    }
  }

  async requestPermission(): Promise<boolean> {
    if (!('Notification' in window)) {
      this.showToast('Push Notifications are not supported in this browser.');
      return false;
    }

    try {
      const permission = await Notification.requestPermission();
      this.permissionStatus.set(permission);

      if (permission === 'granted') {
        this.notificationsEnabled.set(true);
        localStorage.setItem('bilo_push_enabled', 'true');
        this.showToast('Push Notifications enabled successfully!');
        
        // Attempt SW subscription
        await this.subscribeToPush();
        
        // Dispatch initial welcome notification
        this.sendNotification(
          'Notifications Activated!',
          'You will now receive alerts for new tasks and status updates.',
          'system'
        );
        return true;
      } else if (permission === 'denied') {
        this.notificationsEnabled.set(false);
        localStorage.setItem('bilo_push_enabled', 'false');
        this.showToast('Notification permission was blocked in browser settings.');
        return false;
      }
    } catch (error) {
      console.error('[bilo Push] Error requesting permission:', error);
    }
    return false;
  }

  async subscribeToPush() {
    if (!this.swRegistration || !('pushManager' in this.swRegistration)) {
      return;
    }

    try {
      let sub = await this.swRegistration.pushManager.getSubscription();
      if (!sub) {
        this.isSubscribed.set(true);
      } else {
        this.isSubscribed.set(true);
      }
    } catch (err) {
      console.warn('[bilo Push] Failed to register push subscription:', err);
    }
  }

  toggleNotifications(enable?: boolean) {
    if (this.permissionStatus() === 'unsupported') {
      this.showToast('Push Notifications are not supported in this browser');
      return;
    }

    const targetState = enable !== undefined ? enable : !this.notificationsEnabled();

    if (targetState && this.permissionStatus() !== 'granted') {
      this.requestPermission();
      return;
    }

    this.notificationsEnabled.set(targetState);
    localStorage.setItem('bilo_push_enabled', String(targetState));

    if (targetState) {
      this.showToast('Push Notifications enabled');
    } else {
      this.showToast('Push Notifications disabled');
    }
  }

  toggleSetting(key: 'create' | 'status_change') {
    if (this.permissionStatus() === 'unsupported') {
      return;
    }

    if (key === 'create') {
      const val = !this.notifyOnTaskCreate();
      this.notifyOnTaskCreate.set(val);
      localStorage.setItem('bilo_notify_task_create', String(val));
    } else if (key === 'status_change') {
      const val = !this.notifyOnStatusChange();
      this.notifyOnStatusChange.set(val);
      localStorage.setItem('bilo_notify_status_change', String(val));
    }
  }

  syncPermissionState(): 'default' | 'granted' | 'denied' | 'unsupported' {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      this.permissionStatus.set('unsupported');
      return 'unsupported';
    }

    const current = Notification.permission;
    this.permissionStatus.set(current);
    if (current !== 'granted') {
      this.notificationsEnabled.set(false);
      localStorage.setItem('bilo_push_enabled', 'false');
    }
    return current;
  }

  setVapidPublicKey(key: string) {
    const clean = (key || '').trim();
    this.vapidPublicKey.set(clean);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('bilo_vapid_public_key', clean);
    }
  }

  async subscribeToWebPush(vapidKeyOverride?: string): Promise<{ subscription?: PushSubscription; error?: string }> {
    const key = (vapidKeyOverride || this.vapidPublicKey() || '').trim();
    if (!key) {
      return { error: 'VAPID public key is required to subscribe to Web Push.' };
    }
    if (!this.swRegistration || !('pushManager' in this.swRegistration)) {
      return { error: 'PushManager is unavailable in this browser or Service Worker is not ready.' };
    }
    try {
      const existing = await this.swRegistration.pushManager.getSubscription();
      if (existing) {
        this.pushSubscription.set(existing);
        return { subscription: existing };
      }
      const applicationServerKey = urlBase64ToUint8Array(key);
      const sub = await this.swRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer
      });
      this.pushSubscription.set(sub);
      this.setVapidPublicKey(key);
      return { subscription: sub };
    } catch (e: any) {
      return { error: e?.message || 'Failed to subscribe to VAPID Web Push.' };
    }
  }

  async unsubscribeFromWebPush(): Promise<boolean> {
    try {
      const sub = this.pushSubscription() || (await this.swRegistration?.pushManager?.getSubscription());
      if (sub) {
        await sub.unsubscribe();
      }
      this.pushSubscription.set(null);
      return true;
    } catch {
      return false;
    }
  }

  async sendNotification(
    title: string,
    body: string,
    type: PushNotificationLog['type'] = 'system',
    data: any = {}
  ): Promise<boolean> {
    const livePermission = this.syncPermissionState();

    if (!this.notificationsEnabled() || livePermission !== 'granted') {
      return false;
    }

    const options: any = {
      body,
      icon: '/bilo-icon-dark.png',
      badge: '/bilo-icon-dark.png',
      vibrate: [100, 50, 100],
      tag: `bilo-notify-${Date.now()}`,
      data: { url: '/', ...data },
      actions: data?.actions || [
        { action: 'open', title: 'Open' },
        { action: 'mark_done', title: 'Mark Done' }
      ]
    };

    let sent = false;

    // Method A: Service Worker showNotification (preferred for background & PWA)
    if (this.swRegistration && 'showNotification' in this.swRegistration) {
      try {
        await this.swRegistration.showNotification(title, options);
        sent = true;
      } catch (err: any) {
        console.warn('[bilo Push] SW showNotification failed, falling back to window Notification:', err);
        if (err?.name === 'NotAllowedError' || String(err?.message).includes('denied') || String(err?.message).includes('permission')) {
          this.syncPermissionState();
          return false;
        }
      }
    }

    // Method B: Standard Window Notification API fallback
    if (!sent && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const notif = new Notification(title, options);
        notif.onclick = () => {
          window.focus();
          notif.close();
        };
        sent = true;
      } catch (err: any) {
        console.error('[bilo Push] Notification creation failed:', err);
        if (err?.name === 'NotAllowedError' || String(err?.message).includes('denied') || String(err?.message).includes('permission')) {
          this.syncPermissionState();
          return false;
        }
      }
    }

    if (sent) {
      const logEntry: PushNotificationLog = {
        id: crypto.randomUUID(),
        title,
        body,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        type
      };

      this.notificationHistory.update(list => [logEntry, ...list.slice(0, 19)]);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.getHistoryStorageKey(), JSON.stringify(this.notificationHistory()));
      }
    }

    return sent;
  }

  isSendingTest = signal<boolean>(false);

  async sendTestNotification(): Promise<boolean> {
    if (this.isSendingTest()) return false;
    this.isSendingTest.set(true);

    try {
      if (this.permissionStatus() !== 'granted') {
        const granted = await this.requestPermission();
        if (!granted) return false;
      }

      const success = await this.sendNotification(
        'bilo Push Notification Test',
        'Push notifications active for task creation & status updates!',
        'test'
      );

      if (success) {
        this.showToast('Test Notification triggered successfully!');
      } else {
        this.showToast('Failed to trigger test notification. Check browser settings.');
      }
      return success;
    } finally {
      setTimeout(() => {
        this.isSendingTest.set(false);
      }, 1500);
    }
  }

  notifyTaskCreated(taskTitle: string) {
    if (!this.notifyOnTaskCreate()) return;
    this.sendNotification(
      'New Task Created',
      `"${taskTitle}" was added to your workspace.`,
      'created'
    );
  }

  notifyTaskStatusChanged(taskTitle: string, fromStatus: string, toStatus: string) {
    if (!this.notifyOnStatusChange()) return;
    this.sendNotification(
      'Task Status Changed',
      `"${taskTitle}" moved from ${fromStatus} to ${toStatus}.`,
      'status_change'
    );
  }

  notifyUserMentioned(mentionedUsers: string[], authorName: string, taskTitle: string, commentPreview: string) {
    if (!mentionedUsers || mentionedUsers.length === 0) return;
    if (!this.isEventEnabled('mention')) return;
    const handles = mentionedUsers.map(u => `@${u}`).join(', ');
    const snippet = commentPreview.length > 90 ? commentPreview.slice(0, 87) + '...' : commentPreview;
    const title = `Mentioned ${handles} in "${taskTitle}"`;
    const body = `${authorName}: ${snippet}`;
    this.dispatchEventNotification(title, body, 'mention');
  }

  isEventEnabled(type: NotificationEventType): boolean {
    const prefs = this.eventPreferences();
    return prefs[type] !== false;
  }

  toggleChannel(channel: keyof NotificationChannels) {
    this.channels.update(c => {
      const next = { ...c, [channel]: !c[channel] };
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('bilo_notification_channels', JSON.stringify(next));
      }
      return next;
    });
  }

  toggleEventPreference(type: NotificationEventType) {
    this.eventPreferences.update(p => {
      const next = { ...p, [type]: !p[type] };
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('bilo_notification_event_prefs', JSON.stringify(next));
      }
      return next;
    });
  }

  markAllAsRead() {
    this.notificationHistory.update(list => list.map(n => ({ ...n, read: true })));
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.getHistoryStorageKey(), JSON.stringify(this.notificationHistory()));
    }
  }

  dispatchEventNotification(title: string, body: string, type: NotificationEventType) {
    if (!this.isEventEnabled(type)) return;
    const ch = this.channels();
    const dispatchedChannels: ('push' | 'in_app' | 'email')[] = [];

    if (ch.inApp) {
      dispatchedChannels.push('in_app');
      this.showToast(`${title} — ${body}`);
    }
    if (ch.email) {
      dispatchedChannels.push('email');
    }
    if (ch.push && this.notificationsEnabled() && this.permissionStatus() === 'granted') {
      dispatchedChannels.push('push');
      this.sendNotification(title, body, type);
      return;
    }

    if (dispatchedChannels.length > 0) {
      const entry: PushNotificationLog = {
        id: crypto.randomUUID(),
        title,
        body,
        time: new Date().toISOString(),
        type,
        read: false,
        channels: dispatchedChannels
      };
      this.notificationHistory.update(list => [entry, ...list].slice(0, 50));
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.getHistoryStorageKey(), JSON.stringify(this.notificationHistory()));
      }
    }
  }

  notifyTaskAssigned(taskTitle: string, assignee: string) {
    this.dispatchEventNotification('Task Assigned', `"${taskTitle}" was assigned to ${assignee}.`, 'task_assigned');
  }

  notifyTaskDueTomorrow(taskTitle: string, dueDate: string) {
    this.dispatchEventNotification('Task Due Tomorrow', `"${taskTitle}" is due tomorrow (${dueDate}).`, 'due_tomorrow');
  }

  notifyTaskOverdue(taskTitle: string, dueDate: string) {
    this.dispatchEventNotification('Task Overdue', `"${taskTitle}" is overdue (was due ${dueDate}).`, 'overdue');
  }

  notifyCommentAdded(taskTitle: string, authorName: string, preview: string) {
    const snippet = preview.length > 80 ? preview.slice(0, 77) + '...' : preview;
    this.dispatchEventNotification('Comment Added', `${authorName} commented on "${taskTitle}": ${snippet}`, 'comment_added');
  }

  notifyCommentReply(taskTitle: string, authorName: string, preview: string) {
    const snippet = preview.length > 80 ? preview.slice(0, 77) + '...' : preview;
    this.dispatchEventNotification('Comment Reply', `${authorName} replied on "${taskTitle}": ${snippet}`, 'comment_reply');
  }

  notifyPriorityChanged(taskTitle: string, fromPriority: string, toPriority: string) {
    this.dispatchEventNotification(
      'Priority Changed',
      `"${taskTitle}" priority changed from ${fromPriority.toUpperCase()} to ${toPriority.toUpperCase()}.`,
      'priority_change'
    );
  }

  notifyTaskBlocked(taskTitle: string, blockerTitle: string) {
    this.dispatchEventNotification('Task Blocked', `"${taskTitle}" is now blocked by "${blockerTitle}".`, 'task_blocked');
  }

  notifySprintStarted(sprintName: string, endDate?: string) {
    const suffix = endDate ? ` (ends ${endDate})` : '';
    this.dispatchEventNotification('Sprint Started', `${sprintName} is now active${suffix}.`, 'sprint_started');
  }

  notifySprintEnding(sprintName: string, endDate: string) {
    this.dispatchEventNotification('Sprint Ending Soon', `${sprintName} ends on ${endDate}.`, 'sprint_ending');
  }

  notifyMilestoneCompleted(milestoneTitle: string) {
    this.dispatchEventNotification('Milestone Completed', `Milestone "${milestoneTitle}" has been completed!`, 'milestone_completed');
  }

  notifyAddedToProject(projectName: string, role: string) {
    this.dispatchEventNotification('Added to Project', `You were added to "${projectName}" as ${role.toUpperCase()}.`, 'project_added');
  }

  checkScheduledDeadlines(
    tasks: Array<{ id: string; title: string; due_date?: string; completed?: boolean; status?: string }> = [],
    sprints: Array<{ id: string; name: string; end_date?: string; status?: string }> = []
  ) {
    if (typeof localStorage === 'undefined') return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const toStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const todayStr = toStr(today);
    const tomorrow = new Date(today.getTime() + 86400000);
    const tomorrowStr = toStr(tomorrow);

    const notifiedKey = `bilo_deadline_alerts_${todayStr}`;
    let alreadyNotified: Set<string>;
    try {
      alreadyNotified = new Set(JSON.parse(localStorage.getItem(notifiedKey) || '[]'));
    } catch {
      alreadyNotified = new Set();
    }

    let changed = false;

    for (const t of tasks) {
      if (t.completed || (t.status || '').toLowerCase() === 'done' || !t.due_date) continue;
      const due = t.due_date.slice(0, 10);
      if (due === tomorrowStr && !alreadyNotified.has(`due_tomorrow:${t.id}`)) {
        this.notifyTaskDueTomorrow(t.title, due);
        alreadyNotified.add(`due_tomorrow:${t.id}`);
        changed = true;
      } else if (due < todayStr && !alreadyNotified.has(`overdue:${t.id}`)) {
        this.notifyTaskOverdue(t.title, due);
        alreadyNotified.add(`overdue:${t.id}`);
        changed = true;
      }
    }

    for (const s of sprints) {
      if (s.status !== 'active' || !s.end_date) continue;
      const end = s.end_date.slice(0, 10);
      if ((end === todayStr || end === tomorrowStr) && !alreadyNotified.has(`sprint_ending:${s.id}`)) {
        this.notifySprintEnding(s.name, end);
        alreadyNotified.add(`sprint_ending:${s.id}`);
        changed = true;
      }
    }

    if (changed) {
      try {
        localStorage.setItem(notifiedKey, JSON.stringify(Array.from(alreadyNotified)));
      } catch {}
    }
  }

  clearHistory() {
    this.notificationHistory.set([]);
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(this.getHistoryStorageKey());
      localStorage.removeItem('bilo_notification_history');
    }
    this.showToast('Notification log cleared');
  }

  showToast(message: string) {
    if (this.toastService) {
      this.toastService.show(message, { type: 'info', icon: 'fi fi-rr-bell text-amber' });
    }
    this.toastMessage.set(message);
    setTimeout(() => {
      if (this.toastMessage() === message) {
        this.toastMessage.set(null);
      }
    }, 3500);
  }
}
