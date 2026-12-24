import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ErrorMonitorService } from './error-monitor.service';

describe('ErrorMonitorService', () => {
  let service: ErrorMonitorService;

  beforeEach(() => {
    localStorage.clear();
    service = new ErrorMonitorService();
    service.clearAll();
  });

  it('tracks sync failure with entityKey, operation, and retryable callback (BIL-102 UPDATE_TASK)', async () => {
    const retrySpy = vi.fn().mockResolvedValue(true);
    const ev = service.captureSyncFailure(
      'BIL-102',
      'UPDATE_TASK',
      'Network timeout while saving task',
      'HTTP 504 Gateway Timeout',
      retrySpy
    );

    expect(ev.category).toBe('sync');
    expect(ev.entityKey).toBe('BIL-102');
    expect(ev.operation).toBe('UPDATE_TASK');
    expect(ev.hasRetry).toBe(true);
    expect(service.activeSyncAlert()?.id).toBe(ev.id);
    expect(service.unresolvedCount()).toBe(1);

    const ok = await service.retryEvent(ev.id);
    expect(ok).toBe(true);
    expect(retrySpy).toHaveBeenCalledTimes(1);
    expect(service.unresolvedCount()).toBe(0);
    expect(service.activeSyncAlert()).toBeNull();
  });

  it('captures API errors and Service Worker failures', () => {
    const apiErr = service.captureApiError('FETCH_TASKS', { message: 'RLS violation', status: 403, code: '42501' }, 'BIL-10');
    expect(apiErr.category).toBe('api');
    expect(apiErr.statusCode).toBe(403);
    expect(apiErr.details).toContain('42501');

    const swErr = service.captureServiceWorkerError('SW_REGISTER', new Error('Script evaluation failed'));
    expect(swErr.category).toBe('service_worker');
    expect(swErr.operation).toBe('SW_REGISTER');
    expect(service.events()).toHaveLength(2);
  });

  it('records performance metrics and flags slow operations above threshold', async () => {
    const fast = service.recordPerformance('API:GET_PROJECTS', 120, 500);
    expect(fast.slow).toBe(false);

    const slow = service.recordPerformance('API:UPDATE_TASK', 1450, 1000);
    expect(slow.slow).toBe(true);

    const measured = await service.measureAsync('TASK_CALC', async () => 42, 500);
    expect(measured).toBe(42);
    expect(service.performanceMetrics().some(m => m.name === 'TASK_CALC')).toBe(true);
  });

  it('exports diagnostics JSON and dismisses alerts cleanly', async () => {
    const retrySpy = vi.fn().mockResolvedValue(true);
    const ev = service.captureSyncFailure('BIL-105', 'CREATE_TASK', 'Failed', undefined, retrySpy);
    const json = service.exportDiagnosticsJson();
    expect(json).toContain('BIL-105');
    expect(json).toContain('CREATE_TASK');

    service.dismissEvent(ev.id);
    expect(service.unresolvedCount()).toBe(0);
    // Dismissed event should no longer retain its retry closure
    expect(await service.retryEvent(ev.id)).toBe(false);
    expect(retrySpy).not.toHaveBeenCalled();
  });

  it('clears stale hasRetry flags when restoring persisted events after reload', () => {
    service.captureSyncFailure('BIL-200', 'UPDATE_TASK', 'Saved before reload', undefined, async () => true);
    service.ngOnDestroy();

    const reloaded = new ErrorMonitorService();
    expect(reloaded.events().length).toBeGreaterThan(0);
    expect(reloaded.events()[0].hasRetry).toBe(false);
    reloaded.ngOnDestroy();
  });
});
