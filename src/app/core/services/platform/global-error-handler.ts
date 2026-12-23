import { ErrorHandler, Injectable, Injector } from '@angular/core';
import { ErrorMonitorService } from './error-monitor.service';

@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  constructor(private injector: Injector) {}

  handleError(error: any): void {
    try {
      const monitor = this.injector.get(ErrorMonitorService, null);
      const msg = error?.message || (typeof error === 'string' ? error : 'Unhandled application error');
      monitor?.captureError('runtime', msg, {
        operation: 'ANGULAR_ERROR',
        details: error?.stack ? String(error.stack) : undefined
      });
    } catch {}
    console.error('[Bilo GlobalErrorHandler]', error);
  }
}
