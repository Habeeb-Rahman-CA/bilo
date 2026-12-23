-- Estimation & Effort Tracking columns on public.tasks
-- Supports: story_points, original estimate (estimated_hours), remaining estimate (remaining_hours), actual effort (logged_hours)

alter table public.tasks
    add column if not exists story_points integer;

alter table public.tasks
    add column if not exists estimated_hours numeric(8,2);

alter table public.tasks
    add column if not exists remaining_hours numeric(8,2);

alter table public.tasks
    add column if not exists logged_hours numeric(8,2) default 0;
