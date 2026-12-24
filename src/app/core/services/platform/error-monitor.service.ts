import { Injectable, signal, computed, OnDestroy } from '@angular/core';

export type ErrorMonitorCategory = 'runtime' | 'api' | 'sync' | 'service_worker' | 'performance';

export interface MonitoredErrorEvent {
  id: string;
  category: ErrorMonitorCategory;
  operation?: string;
  entityKey?: string;
  message: string;
  details?: string;
  statusCode?: number;
  timestamp: string;
  resolved: boolean;
  hasRetry: boolean;
}

export interface PerformanceMetric {
  id: string;
  name: string;
  durationMs: number;
  thresholdMs: number;
  slow: boolean;
  timestamp: string;
}

@Injectable({
  providedIn: 'root'
})
export class ErrorMonitorService implements OnDestroy {
  events = signal<MonitoredErrorEvent[]>([]);
  performanceMetrics = signal<PerformanceMetric[]>([]);
  selectedEventForDetails = signal<MonitoredErrorEvent | null>(null);
  retryingEventId = signal<string | null>(null);

  readonly unresolvedCount = computed(() => this.events().filter(e => !e.resolved).length);
  readonly activeSyncAlert = computed<MonitoredErrorEvent | null>(
    () => this.events().find(e => !e.resolved && (e.category === 'sync' || e.category === 'api')) || null
  );

  private retryHandlers = new Map<string, () => Promise<boolean | void>>();
  private readonly STORAGE_KEY = 'bilo_error_monitor_events';
  private windowErrorHandler: ((event: ErrorEvent) => void) | null = null;
  private unhandledRejectionHandler: ((event: PromiseRejectionEvent) => void) | null = null;

  constructor() {
    this.loadFromStorage();
    this.attachGlobalListeners();
    this.collectInitialPerformanceMetrics();
  }

  private loadFromStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          // Retry closures do not survive page reloads, so clear stale hasRetry flags
          this.events.set(
            parsed.slice(0, 100).map((ev: MonitoredErrorEvent) => ({ ...ev, hasRetry: false }))
          );
        }
      }
    } catch {}
  }

  private saveToStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.events().slice(0, 100)));
    } catch {}
  }

  private safeSerialize(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  private attachGlobalListeners() {
    if (typeof window === 'undefined') return;
    this.windowErrorHandler = (event: ErrorEvent) => {
      if (!event?.message) return;
      this.captureError('runtime', event.message, {
        operation: 'WINDOW_ERROR',
        details: event.error?.stack || `${event.filename || ''}:${event.lineno || 0}:${event.colno || 0}`
      });
    };
    window.addEventListener('error', this.windowErrorHandler);

    this.unhandledRejectionHandler = (event: PromiseRejectionEvent) => {
      const reason = event?.reason;
      const msg = reason?.message || (typeof reason === 'string' ? reason : 'Unhandled Promise Rejection');
      this.captureError('runtime', msg, {
        operation: 'UNHANDLED_REJECTION',
        details: reason?.stack || this.safeSerialize(reason || {})
      });
    };
    window.addEventListener('unhandledrejection', this.unhandledRejectionHandler);
  }

  ngOnDestroy() {
    if (typeof window !== 'undefined') {
      if (this.windowErrorHandler) {
        window.removeEventListener('error', this.windowErrorHandler);
        this.windowErrorHandler = null;
      }
      if (this.unhandledRejectionHandler) {
        window.removeEventListener('unhandledrejection', this.unhandledRejectionHandler);
        this.unhandledRejectionHandler = null;
      }
    }
  }

  private collectInitialPerformanceMetrics() {
    if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return;
    try {
      const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      if (navEntries && navEntries.length > 0) {
        const nav = navEntries[0];
        const ttfb = Math.max(0, Math.round(nav.responseStart - nav.requestStart));
        const domLoad = Math.max(0, Math.round(nav.domContentLoadedEventEnd - nav.startTime));
        if (ttfb > 0) this.recordPerformance('TTFB', ttfb, 800);
        if (domLoad > 0) this.recordPerformance('DOM_LOAD', domLoad, 2500);
      }
      const paintEntries = performance.getEntriesByType('paint');
      const fcp = paintEntries?.find(p => p.name === 'first-contentful-paint');
      if (fcp) {
        this.recordPerformance('FCP', Math.round(fcp.startTime), 1800);
      }
    } catch {}
  }

  captureError(
    category: ErrorMonitorCategory,
    message: string,
    opts?: {
      operation?: string;
      entityKey?: string;
      details?: string;
      statusCode?: number;
      retryFn?: () => Promise<boolean | void>;
    }
  ): MonitoredErrorEvent {
    const id = crypto.randomUUID();
    const entry: MonitoredErrorEvent = {
      id,
      category,
      operation: opts?.operation,
      entityKey: opts?.entityKey,
      message: (message || 'Unexpected error').trim(),
      details: opts?.details,
      statusCode: opts?.statusCode,
      timestamp: new Date().toISOString(),
      resolved: false,
      hasRetry: typeof opts?.retryFn === 'function'
    };

    if (opts?.retryFn) {
      this.retryHandlers.set(id, opts.retryFn);
    }

    this.events.update(list => [entry, ...list].slice(0, 100));
    this.saveToStorage();
    return entry;
  }

  captureSyncFailure(
    entityKey: string,
    operation: string,
    message: string,
    details?: string,
    retryFn?: () => Promise<boolean | void>
  ): MonitoredErrorEvent {
    return this.captureError('sync', message, {
      entityKey,
      operation,
      details,
      retryFn
    });
  }

  captureApiError(
    operation: string,
    error: any,
    entityKey?: string,
    retryFn?: () => Promise<boolean | void>
  ): MonitoredErrorEvent {
    const msg = error?.message || (typeof error === 'string' ? error : 'API request failed');
    const code = typeof error?.status === 'number' ? error.status : undefined;
    const details = error?.details || error?.hint || error?.code || error?.stack || undefined;
    return this.captureError('api', msg, {
      operation,
      entityKey,
      statusCode: code,
      details: details ? String(details) : undefined,
      retryFn
    });
  }

  captureServiceWorkerError(operation: string, error: any): MonitoredErrorEvent {
    const msg = error?.message || (typeof error === 'string' ? error : 'Service Worker failure');
    return this.captureError('service_worker', msg, {
      operation,
      details: error?.stack ? String(error.stack) : undefined
    });
  }

  recordPerformance(name: string, durationMs: number, thresholdMs: number = 1000): PerformanceMetric {
    const metric: PerformanceMetric = {
      id: crypto.randomUUID(),
      name,
      durationMs: Math.round(durationMs),
      thresholdMs,
      slow: durationMs > thresholdMs,
      timestamp: new Date().toISOString()
    };
    this.performanceMetrics.update(list => [metric, ...list].slice(0, 100));
    return metric;
  }

  async measureAsync<T>(name: string, fn: () => Promise<T>, thresholdMs: number = 1000): Promise<T> {
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      return await fn();
    } finally {
      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.recordPerformance(name, end - start, thresholdMs);
    }
  }

  async retryEvent(id: string): Promise<boolean> {
    const handler = this.retryHandlers.get(id);
    if (!handler) return false;
    this.retryingEventId.set(id);
    try {
      const res = await handler();
      const succeeded = res !== false;
      if (succeeded) {
        this.events.update(list =>
          list.map(e => (e.id === id ? { ...e, resolved: true } : e))
        );
        this.retryHandlers.delete(id);
        if (this.selectedEventForDetails()?.id === id) {
          this.selectedEventForDetails.set(null);
        }
        this.saveToStorage();
      }
      return succeeded;
    } catch (e: any) {
      this.events.update(list =>
        list.map(ev =>
          ev.id === id
            ? { ...ev, message: e?.message || ev.message, timestamp: new Date().toISOString() }
            : ev
        )
      );
      this.saveToStorage();
      return false;
    } finally {
      this.retryingEventId.set(null);
    }
  }

  dismissEvent(id: string) {
    this.retryHandlers.delete(id);
    this.events.update(list =>
      list.map(e => (e.id === id ? { ...e, resolved: true, hasRetry: false } : e))
    );
    if (this.selectedEventForDetails()?.id === id) {
      this.selectedEventForDetails.set(null);
    }
    this.saveToStorage();
  }

  clearAll() {
    this.events.set([]);
    this.performanceMetrics.set([]);
    this.retryHandlers.clear();
    this.selectedEventForDetails.set(null);
    this.saveToStorage();
  }

  exportDiagnosticsJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
        events: this.events(),
        performanceMetrics: this.performanceMetrics()
      },
      null,
      2
    );
  }
}
