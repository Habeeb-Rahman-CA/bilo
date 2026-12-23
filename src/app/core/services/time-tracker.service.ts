import { Injectable, signal, OnDestroy } from '@angular/core';
import { TaskService } from './task.service';

export type TimerState = 'idle' | 'running' | 'paused';

@Injectable({
  providedIn: 'root'
})
export class TimeTrackerService implements OnDestroy {
  activeTaskId = signal<string | null>(null);
  state = signal<TimerState>('idle');
  elapsedSeconds = signal<number>(0);

  private intervalId: any = null;

  constructor(private taskService: TaskService) {}

  start(taskId: string) {
    if (!taskId) return;

    // If switching to a different task, reset elapsed seconds first
    if (this.activeTaskId() && this.activeTaskId() !== taskId) {
      this.clearInterval();
      this.elapsedSeconds.set(0);
    }

    this.activeTaskId.set(taskId);
    this.state.set('running');
    this.clearInterval();
    this.intervalId = setInterval(() => {
      this.elapsedSeconds.update(s => s + 1);
    }, 1000);
  }

  pause() {
    if (this.state() !== 'running') return;
    this.clearInterval();
    this.state.set('paused');
  }

  async stop(): Promise<{ taskId: string | null; loggedHoursAdded: number }> {
    const taskId = this.activeTaskId();
    const seconds = this.elapsedSeconds();

    this.clearInterval();
    this.state.set('idle');
    this.activeTaskId.set(null);
    this.elapsedSeconds.set(0);

    if (!taskId || seconds <= 0) {
      return { taskId, loggedHoursAdded: 0 };
    }

    const rawHours = seconds / 3600;
    const hoursAdded = Math.max(0.01, Math.round(rawHours * 100) / 100);
    await this.taskService.logTaskHours(taskId, hoursAdded);
    return { taskId, loggedHoursAdded: hoursAdded };
  }

  formatDuration(totalSeconds: number): string {
    const secs = Math.max(0, Math.floor(totalSeconds));
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
  }

  private clearInterval() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  ngOnDestroy() {
    this.clearInterval();
  }
}
