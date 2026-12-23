-- Recurring Tasks columns on public.tasks
-- Supports: daily, weekly, monthly, and custom (every N days/weeks/months) with optional end date

alter table public.tasks
    add column if not exists recurrence_rule text;

alter table public.tasks
    add column if not exists recurrence_interval integer default 1;

alter table public.tasks
    add column if not exists recurrence_unit text;

alter table public.tasks
    add column if not exists recurrence_end_date date;
