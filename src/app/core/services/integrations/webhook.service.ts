import { Injectable, signal } from '@angular/core';
import { SupabaseService } from '../auth/supabase.service';
import { AuthService } from '../auth/auth.service';
import { ProjectWebhook, WebhookDelivery, WebhookEventType, ProjectApiKey } from '../../models/project.model';
import { sha256Hex as sharedSha256Hex, hmacSha256Hex as sharedHmacSha256Hex } from '../../utils/security/crypto.util';

export const WEBHOOK_EVENTS: { key: WebhookEventType; label: string; description: string }[] = [
  { key: 'task.created', label: 'task.created', description: 'Triggered when a new task is created' },
  { key: 'task.updated', label: 'task.updated', description: 'Triggered when task fields or status change' },
  { key: 'task.completed', label: 'task.completed', description: 'Triggered when a task is marked completed/Done' },
  { key: 'task.assigned', label: 'task.assigned', description: 'Triggered when a task assignee is set or changed' },
  { key: 'comment.created', label: 'comment.created', description: 'Triggered when a new comment is posted on a task' }
];

export const DEFAULT_API_SCOPES = [
  'projects:read',
  'tasks:read',
  'tasks:write',
  'comments:read',
  'comments:write'
];

@Injectable({
  providedIn: 'root'
})
export class WebhookService {
  webhooks = signal<ProjectWebhook[]>([]);
  deliveries = signal<WebhookDelivery[]>([]);
  apiKeys = signal<ProjectApiKey[]>([]);
  loading = signal<boolean>(false);

  private readonly STORAGE_HOOKS_KEY = 'bilo_project_webhooks';
  private readonly STORAGE_DELIVERIES_KEY = 'bilo_webhook_deliveries';
  private readonly STORAGE_API_KEYS_KEY = 'bilo_project_api_keys';

  constructor(
    private supabaseService: SupabaseService,
    private authService: AuthService
  ) {
    this.loadFromStorage();
  }

  private loadFromStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      const h = localStorage.getItem(this.STORAGE_HOOKS_KEY);
      if (h) this.webhooks.set(JSON.parse(h));
      const d = localStorage.getItem(this.STORAGE_DELIVERIES_KEY);
      if (d) this.deliveries.set(JSON.parse(d));
      const k = localStorage.getItem(this.STORAGE_API_KEYS_KEY);
      if (k) this.apiKeys.set(JSON.parse(k));
    } catch {}
  }

  private saveToStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(this.STORAGE_HOOKS_KEY, JSON.stringify(this.webhooks()));
      localStorage.setItem(this.STORAGE_DELIVERIES_KEY, JSON.stringify(this.deliveries().slice(0, 100)));
      localStorage.setItem(this.STORAGE_API_KEYS_KEY, JSON.stringify(this.apiKeys()));
    } catch {}
  }

  async loadForProject(projectId: string) {
    if (!projectId || !this.supabaseService.isConfigured || !this.supabaseService.isOnline()) return;
    this.loading.set(true);
    try {
      const sb = this.supabaseService.supabase;
      const [hooksRes, keysRes, delRes] = await Promise.all([
        sb.from('project_webhooks').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
        sb.from('project_api_keys').select('*').eq('project_id', projectId).is('revoked_at', null).order('created_at', { ascending: false }),
        sb.from('webhook_deliveries').select('*').eq('project_id', projectId).order('delivered_at', { ascending: false }).limit(50)
      ]);
      if (!hooksRes.error && Array.isArray(hooksRes.data)) {
        this.webhooks.update(list => [
          ...(hooksRes.data as ProjectWebhook[]),
          ...list.filter(w => w.project_id !== projectId)
        ]);
      }
      if (!keysRes.error && Array.isArray(keysRes.data)) {
        this.apiKeys.update(list => [
          ...(keysRes.data as ProjectApiKey[]),
          ...list.filter(k => k.project_id !== projectId)
        ]);
      }
      if (!delRes.error && Array.isArray(delRes.data)) {
        this.deliveries.update(list => [
          ...(delRes.data as WebhookDelivery[]),
          ...list.filter(d => d.project_id !== projectId)
        ].slice(0, 100));
      }
      this.saveToStorage();
    } catch (e) {
      console.warn('[WebhookService] loadForProject notice:', e);
    } finally {
      this.loading.set(false);
    }
  }

  getWebhooksForProject(projectId: string): ProjectWebhook[] {
    return this.webhooks().filter(w => w.project_id === projectId);
  }

  getDeliveriesForProject(projectId: string): WebhookDelivery[] {
    return this.deliveries().filter(d => d.project_id === projectId);
  }

  getApiKeysForProject(projectId: string): ProjectApiKey[] {
    return this.apiKeys().filter(k => k.project_id === projectId && !k.revoked_at);
  }

  // --- API Keys ---

  async sha256Hex(input: string): Promise<string> {
    return sharedSha256Hex(input);
  }

  async hmacSha256Hex(secret: string, payload: string): Promise<string> {
    return sharedHmacSha256Hex(secret, payload);
  }

  async createApiKey(
    projectId: string,
    name: string,
    scopes: string[] = DEFAULT_API_SCOPES
  ): Promise<{ apiKey: ProjectApiKey; rawKey: string }> {
    const cleanName = (name || 'External Integration').trim();
    const randomPart = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '').slice(0, 32);
    const rawKey = `bilo_live_${randomPart}`;
    const keyPrefix = rawKey.slice(0, 18);
    const keyHash = await this.sha256Hex(rawKey);
    const currentUser = this.authService.user();

    const record: ProjectApiKey = {
      id: crypto.randomUUID(),
      project_id: projectId,
      user_id: currentUser?.id,
      name: cleanName,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      scopes: scopes.length > 0 ? scopes : DEFAULT_API_SCOPES,
      revoked_at: null,
      created_at: new Date().toISOString()
    };

    this.apiKeys.update(list => [record, ...list]);
    this.saveToStorage();

    if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
      try {
        await this.supabaseService.supabase.from('project_api_keys').insert([record]);
      } catch (e) {
        console.warn('[WebhookService] createApiKey Supabase insert notice:', e);
      }
    }

    return { apiKey: record, rawKey };
  }

  async revokeApiKey(keyId: string): Promise<boolean> {
    const revokedAt = new Date().toISOString();
    this.apiKeys.update(list =>
      list.map(k => (k.id === keyId ? { ...k, revoked_at: revokedAt } : k))
    );
    this.saveToStorage();

    if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
      try {
        await this.supabaseService.supabase
          .from('project_api_keys')
          .update({ revoked_at: revokedAt })
          .eq('id', keyId);
      } catch (e) {
        console.warn('[WebhookService] revokeApiKey Supabase notice:', e);
      }
    }
    return true;
  }

  // --- Webhooks CRUD ---

  async createWebhook(
    projectId: string,
    input: { name: string; url: string; events: WebhookEventType[]; secret?: string }
  ): Promise<ProjectWebhook | null> {
    const cleanUrl = (input.url || '').trim();
    if (!/^https?:\/\/.+/i.test(cleanUrl)) {
      return null;
    }
    const now = new Date().toISOString();
    const currentUser = this.authService.user();
    const hook: ProjectWebhook = {
      id: crypto.randomUUID(),
      project_id: projectId,
      user_id: currentUser?.id,
      name: (input.name || 'Webhook').trim(),
      url: cleanUrl,
      secret: input.secret?.trim() || undefined,
      events: input.events.length > 0 ? input.events : ['task.created', 'task.updated', 'task.completed', 'task.assigned', 'comment.created'],
      active: true,
      created_at: now,
      updated_at: now
    };

    this.webhooks.update(list => [hook, ...list]);
    this.saveToStorage();

    if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
      try {
        await this.supabaseService.supabase.from('project_webhooks').insert([hook]);
      } catch (e) {
        console.warn('[WebhookService] createWebhook Supabase notice:', e);
      }
    }
    return hook;
  }

  async toggleWebhook(id: string, active: boolean): Promise<void> {
    const updatedAt = new Date().toISOString();
    this.webhooks.update(list =>
      list.map(w => (w.id === id ? { ...w, active, updated_at: updatedAt } : w))
    );
    this.saveToStorage();

    if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
      try {
        await this.supabaseService.supabase
          .from('project_webhooks')
          .update({ active, updated_at: updatedAt })
          .eq('id', id);
      } catch {}
    }
  }

  async deleteWebhook(id: string): Promise<void> {
    this.webhooks.update(list => list.filter(w => w.id !== id));
    this.saveToStorage();

    if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
      try {
        await this.supabaseService.supabase.from('project_webhooks').delete().eq('id', id);
      } catch {}
    }
  }

  // --- Event Dispatch ---

  async dispatchEvent(
    projectId: string,
    event: WebhookEventType,
    data: Record<string, any>
  ): Promise<WebhookDelivery[]> {
    if (!projectId) return [];
    const matching = this.webhooks().filter(
      w => w.project_id === projectId && w.active && w.events.includes(event)
    );
    if (matching.length === 0) return [];

    const results: WebhookDelivery[] = [];
    for (const hook of matching) {
      const delivery = await this.deliverToWebhook(hook, event, data);
      results.push(delivery);
    }
    return results;
  }

  async sendTestWebhook(webhookId: string): Promise<WebhookDelivery | null> {
    const hook = this.webhooks().find(w => w.id === webhookId);
    if (!hook) return null;
    return await this.deliverToWebhook(hook, 'task.updated', {
      test: true,
      message: 'Test webhook delivery from Bilo'
    });
  }

  private async deliverToWebhook(
    hook: ProjectWebhook,
    event: WebhookEventType,
    data: Record<string, any>
  ): Promise<WebhookDelivery> {
    const deliveryId = crypto.randomUUID();
    const now = new Date().toISOString();
    const envelope = {
      id: deliveryId,
      event,
      timestamp: now,
      project_id: hook.project_id,
      data
    };
    const body = JSON.stringify(envelope);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Bilo-Event': event,
      'X-Bilo-Delivery': deliveryId
    };
    if (hook.secret) {
      try {
        headers['X-Bilo-Signature'] = `sha256=${await this.hmacSha256Hex(hook.secret, body)}`;
      } catch {}
    }

    let statusCode: number | undefined;
    let success = false;
    let errorMessage: string | undefined;

    try {
      if (typeof fetch === 'function') {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 10000) : null;
        try {
          const res = await fetch(hook.url, {
            method: 'POST',
            headers,
            body,
            ...(controller ? { signal: controller.signal } : {})
          });
          statusCode = res.status;
          success = res.ok;
          if (!res.ok) {
            errorMessage = `HTTP ${res.status}`;
          }
        } finally {
          if (timeoutId !== null) clearTimeout(timeoutId);
        }
      } else {
        errorMessage = 'Fetch API unavailable';
      }
    } catch (e: any) {
      errorMessage = e?.name === 'AbortError' ? 'Request timed out (10s)' : (e?.message || 'Network or CORS error');
    }

    const delivery: WebhookDelivery = {
      id: deliveryId,
      webhook_id: hook.id,
      project_id: hook.project_id,
      event,
      payload: envelope,
      status_code: statusCode,
      success,
      error_message: errorMessage,
      delivered_at: now
    };

    this.deliveries.update(list => [delivery, ...list].slice(0, 100));
    this.webhooks.update(list =>
      list.map(w =>
        w.id === hook.id
          ? { ...w, last_triggered_at: now, last_status_code: statusCode }
          : w
      )
    );
    this.saveToStorage();

    if (this.supabaseService.isConfigured && this.supabaseService.isOnline()) {
      try {
        await this.supabaseService.supabase.from('webhook_deliveries').insert([delivery]);
        await this.supabaseService.supabase
          .from('project_webhooks')
          .update({ last_triggered_at: now, last_status_code: statusCode ?? null })
          .eq('id', hook.id);
      } catch {}
    }

    return delivery;
  }
}
