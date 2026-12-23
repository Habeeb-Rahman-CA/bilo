import { describe, it, expect } from 'vitest';
import { calculateNextRecurrenceDate, formatRecurrenceLabel } from './recurrence.util';

describe('recurrence.util', () => {
  it('should compute daily, weekly, and monthly next dates', () => {
    expect(calculateNextRecurrenceDate('2026-09-21', 'daily')).toBe('2026-09-22');
    expect(calculateNextRecurrenceDate('2026-09-21', 'weekly')).toBe('2026-09-28');
    expect(calculateNextRecurrenceDate('2026-09-21', 'monthly')).toBe('2026-10-21');
  });

  it('should compute custom recurrence intervals for days, weeks, and months', () => {
    expect(calculateNextRecurrenceDate('2026-09-01', 'custom', 3, 'days')).toBe('2026-09-04');
    expect(calculateNextRecurrenceDate('2026-09-01', 'custom', 2, 'weeks')).toBe('2026-09-15');
    expect(calculateNextRecurrenceDate('2026-09-01', 'custom', 3, 'months')).toBe('2026-12-01');
  });

  it('should return null when next date exceeds recurrence_end_date', () => {
    expect(calculateNextRecurrenceDate('2026-09-25', 'weekly', 1, 'weeks', '2026-09-30')).toBeNull();
  });

  it('should format human-readable recurrence labels', () => {
    expect(formatRecurrenceLabel('daily')).toBe('Daily');
    expect(formatRecurrenceLabel('weekly')).toBe('Weekly');
    expect(formatRecurrenceLabel('monthly')).toBe('Monthly');
    expect(formatRecurrenceLabel('custom', 2, 'weeks')).toBe('Every 2 weeks');
    expect(formatRecurrenceLabel('custom', 1, 'days')).toBe('Every day');
  });
});
