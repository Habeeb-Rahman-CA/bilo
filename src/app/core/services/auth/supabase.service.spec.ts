import { describe, it, expect, vi } from 'vitest';
import { SupabaseService } from './supabase.service';

describe('SupabaseService (Network-Only Connectivity & Health)', () => {
  it('should initialize and report isConfigured status accurately', () => {
    const service = new SupabaseService();
    expect(service.supabase).toBeDefined();
    expect(typeof service.isConfigured).toBe('boolean');
    expect(typeof service.isOnline()).toBe('boolean');
  });

  it('should react to browser offline and online events via isOnline signal', () => {
    const service = new SupabaseService();
    window.dispatchEvent(new Event('offline'));
    expect(service.isOnline()).toBe(false);

    window.dispatchEvent(new Event('online'));
    expect(service.isOnline()).toBe(true);
  });

  it('should return false for checkConnectionHealth when network is unreachable or query errors', async () => {
    const service = new SupabaseService();
    const stubClient = {
      from: () => ({
        select: () => ({
          limit: async () => ({ error: { message: 'Network unreachable' } })
        })
      })
    };
    (service as any).client = stubClient;
    const isHealthy = await service.checkConnectionHealth();
    expect(isHealthy).toBe(false);
  });

  it('should return true for checkConnectionHealth when configured and query succeeds', async () => {
    const service = new SupabaseService();
    const stubClient = {
      from: () => ({
        select: () => ({
          limit: async () => ({ data: [{ id: 'p1' }], error: null })
        })
      })
    };
    (service as any).client = stubClient;
    vi.spyOn(service, 'isConfigured', 'get').mockReturnValue(true);
    const isHealthy = await service.checkConnectionHealth();
    expect(isHealthy).toBe(true);
  });
});
