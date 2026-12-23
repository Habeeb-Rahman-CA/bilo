-- Measurable Objectives (Key Results) JSONB column on public.project_goals

alter table public.project_goals
    add column if not exists objectives jsonb default '[]'::jsonb;
