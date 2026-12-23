import { RecurrenceRule, RecurrenceUnit } from '../../models/project.model';

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function calculateNextRecurrenceDate(
  baseDateStr: string | undefined,
  rule: RecurrenceRule | undefined,
  interval: number = 1,
  unit: RecurrenceUnit = 'weeks',
  endDateStr?: string
): string | null {
  if (!rule || rule === 'none') return null;

  const safeInterval = Math.max(1, Math.floor(Number(interval) || 1));
  const base = baseDateStr && /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)
    ? new Date(baseDateStr + 'T00:00:00')
    : new Date();
  base.setHours(0, 0, 0, 0);

  const next = new Date(base.getTime());

  if (rule === 'daily') {
    next.setDate(next.getDate() + 1);
  } else if (rule === 'weekly') {
    next.setDate(next.getDate() + 7);
  } else if (rule === 'monthly') {
    next.setMonth(next.getMonth() + 1);
  } else if (rule === 'custom') {
    if (unit === 'days') {
      next.setDate(next.getDate() + safeInterval);
    } else if (unit === 'weeks') {
      next.setDate(next.getDate() + safeInterval * 7);
    } else if (unit === 'months') {
      next.setMonth(next.getMonth() + safeInterval);
    }
  }

  const nextStr = toDateStr(next);
  if (endDateStr && /^\d{4}-\d{2}-\d{2}$/.test(endDateStr) && nextStr > endDateStr) {
    return null;
  }

  return nextStr;
}

export function formatRecurrenceLabel(
  rule?: RecurrenceRule,
  interval?: number,
  unit?: RecurrenceUnit
): string {
  if (!rule || rule === 'none') return '';
  if (rule === 'daily') return 'Daily';
  if (rule === 'weekly') return 'Weekly';
  if (rule === 'monthly') return 'Monthly';
  const n = Math.max(1, Math.floor(Number(interval) || 1));
  const u = unit || 'weeks';
  if (n === 1) {
    return `Every ${u.replace(/s$/, '')}`;
  }
  return `Every ${n} ${u}`;
}
