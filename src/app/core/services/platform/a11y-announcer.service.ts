import { Injectable, signal } from '@angular/core';

export type AnnouncementPoliteness = 'polite' | 'assertive';

@Injectable({
  providedIn: 'root'
})
export class A11yAnnouncerService {
  politeMessage = signal<string>('');
  assertiveMessage = signal<string>('');

  private politeTimer: any = null;
  private assertiveTimer: any = null;

  announce(message: string, politeness: AnnouncementPoliteness = 'polite'): void {
    const clean = (message || '').trim();
    if (!clean) return;

    if (politeness === 'assertive') {
      if (this.assertiveTimer) clearTimeout(this.assertiveTimer);
      this.assertiveMessage.set('');
      this.assertiveTimer = setTimeout(() => {
        this.assertiveMessage.set(clean);
      }, 20);
    } else {
      if (this.politeTimer) clearTimeout(this.politeTimer);
      this.politeMessage.set('');
      this.politeTimer = setTimeout(() => {
        this.politeMessage.set(clean);
      }, 20);
    }
  }

  announceError(message: string): void {
    this.announce(message, 'assertive');
  }

  clear(): void {
    this.politeMessage.set('');
    this.assertiveMessage.set('');
  }
}
