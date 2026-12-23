-- Supabase Migration: WHEN / IF / THEN Project Automation Rules

create table if not exists public.project_automations (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references public.projects(id) on delete cascade not null,
    user_id uuid references auth.users(id) on delete cascade,
    name text not null,
    enabled boolean not null default true,
    trigger_type text not null check (trigger_type in (
      'task_created',
      'status_changed',
      'priority_changed',
      'assignee_changed',
      'pr_merged',
      'comment_added'
    )),
    conditions jsonb not null default '[]'::jsonb,
    actions jsonb not null default '[]'::jsonb,
    run_count integer not null default 0,
    last_run_at timestamp with time zone,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_project_automations_project_id on public.project_automations(project_id);

alter table public.project_automations enable row level security;

drop policy if exists "Members can view project automations" on public.project_automations;
drop policy if exists "Admins can manage project automations" on public.project_automations;

create policy "Members can view project automations"
  on public.project_automations for select
  using (public.has_project_permission(project_id, auth.uid(), 'view_project'));

create policy "Admins can manage project automations"
  on public.project_automations for all
  using (public.has_project_permission(project_id, auth.uid(), 'manage_workflow'))
  with check (public.has_project_permission(project_id, auth.uid(), 'manage_workflow'));
