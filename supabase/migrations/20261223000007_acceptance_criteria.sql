-- Structured Acceptance Criteria JSONB column on public.tasks

alter table public.tasks
    add column if not exists acceptance_criteria jsonb default '[]'::jsonb;
