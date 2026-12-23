import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WebhookService, WEBHOOK_EVENTS } from './webhook.service';

describe('WebhookService', () => {
  let service: WebhookService;
  let mockSupabaseService: any;
  let mockAuthService: any;

  beforeEach(() => {
    localStorage.clear();
    mockSupabaseService = {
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
    mockAuthService = {
      user: () => ({ id: 'user-1', email: 'dev@bilo.app' })
    };
    service = new WebhookService(mockSupabaseService, mockAuthService);
  });

  it('defines all 5 required webhook events', () => {
    expect(WEBHOOK_EVENTS.map(e => e.key)).toEqual([
      'task.created',
      'task.updated',
      'task.completed',
      'task.assigned',
      'comment.created'
    ]);
  });

  it('generates SHA-256 hashed project API keys and revokes them', async () => {
    const { apiKey, rawKey } = await service.createApiKey('proj-1', 'CI Bot');
    expect(rawKey.startsWith('bilo_live_')).toBe(true);
    expect(apiKey.key_prefix).toBe(rawKey.slice(0, 18));
    expect(apiKey.key_hash).toHaveLength(64);
    expect(apiKey.key_hash).not.toBe(rawKey);
    expect(service.getApiKeysForProject('proj-1')).toHaveLength(1);

    await service.revokeApiKey(apiKey.id);
    expect(service.getApiKeysForProject('proj-1')).toHaveLength(0);
  });

  it('creates, toggles, deletes webhooks and rejects invalid URLs', async () => {
    const invalid = await service.createWebhook('proj-1', {
      name: 'Bad',
      url: 'ftp://invalid.local',
      events: ['task.created']
    });
    expect(invalid).toBeNull();

    const hook = await service.createWebhook('proj-1', {
      name: 'Slack Hook',
      url: 'https://hooks.example.com/bilo',
      events: ['task.created', 'task.completed'],
      secret: 'whsec_test123'
    });
    expect(hook).not.toBeNull();
    expect(service.getWebhooksForProject('proj-1')).toHaveLength(1);

    await service.toggleWebhook(hook!.id, false);
    expect(service.getWebhooksForProject('proj-1')[0].active).toBe(false);

    await service.deleteWebhook(hook!.id);
    expect(service.getWebhooksForProject('proj-1')).toHaveLength(0);
  });

  it('dispatches HMAC-SHA256 signed webhook deliveries only to matching active hooks', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetchSpy);

    const hook = await service.createWebhook('proj-1', {
      name: 'Deploy Hook',
      url: 'https://hooks.example.com/events',
      events: ['task.completed', 'comment.created'],
      secret: 'super-secret'
    });
    expect(hook).not.toBeNull();

    // Non-subscribed event should not trigger fetch
    const skipped = await service.dispatchEvent('proj-1', 'task.assigned', { task: { id: 't1' } });
    expect(skipped).toHaveLength(0);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Subscribed event should POST with X-Bilo-Event and X-Bilo-Signature
    const delivered = await service.dispatchEvent('proj-1', 'task.completed', { task: { id: 't1', title: 'Ship v2' } });
    expect(delivered).toHaveLength(1);
    expect(delivered[0].success).toBe(true);
    expect(delivered[0].status_code).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [, init] = fetchSpy.mock.calls[0];
    expect(init.headers['X-Bilo-Event']).toBe('task.completed');
    expect(init.headers['X-Bilo-Signature']).toMatch(/^sha256=[a-f0-9]{64}$/);
    expect(service.getDeliveriesForProject('proj-1')).toHaveLength(1);

    vi.unstubAllGlobals();
  });
});
