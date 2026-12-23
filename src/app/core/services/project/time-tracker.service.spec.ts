import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TimeTrackerService } from './time-tracker.service';

describe('TimeTrackerService', () => {
  let service: TimeTrackerService;
  let mockTaskService: any;

  beforeEach(() => {
    vi.useFakeTimers();
    mockTaskService = {
      logTaskHours: vi.fn().mockResolvedValue(null)
    };
    service = new TimeTrackerService(mockTaskService);
  });

  afterEach(() => {
    service.ngOnDestroy();
    vi.useRealTimers();
  });

  it('should start, tick, pause, resume, and stop while logging elapsed hours', async () => {
    service.start('task-1');
    expect(service.state()).toBe('running');
    expect(service.activeTaskId()).toBe('task-1');

    vi.advanceTimersByTime(1800 * 1000); // 30 minutes
    expect(service.elapsedSeconds()).toBe(1800);
    expect(service.formatDuration(1800)).toBe('00:30:00');

    service.pause();
    expect(service.state()).toBe('paused');
    vi.advanceTimersByTime(600 * 1000); // paused: should not tick
    expect(service.elapsedSeconds()).toBe(1800);

    service.start('task-1');
    vi.advanceTimersByTime(1800 * 1000); // another 30 minutes = 1h total
    expect(service.elapsedSeconds()).toBe(3600);

    const res = await service.stop();
    expect(res.loggedHoursAdded).toBe(1);
    expect(mockTaskService.logTaskHours).toHaveBeenCalledWith('task-1', 1);
    expect(service.state()).toBe('idle');
    expect(service.activeTaskId()).toBeNull();
    expect(service.elapsedSeconds()).toBe(0);
  });
});
