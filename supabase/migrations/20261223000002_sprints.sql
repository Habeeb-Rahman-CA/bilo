-- Sprints / Iterations Table & Task Sprint Linkage

create table if not exists public.project_sprints (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references public.projects(id) on delete cascade not null,
    user_id uuid references auth.users(id) on delete cascade,
    name text not null,
    goal text,
    status text not null default 'planned' check (status in ('planned', 'active', 'completed')),
    start_date date,
    end_date date,
    completed_at timestamp with time zone,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_project_sprints_project_id on public.project_sprints(project_id);

alter table public.project_sprints enable row level security;

drop policy if exists "Project members can view project sprints" on public.project_sprints;
create policy "Project members can view project sprints"
    on public.project_sprints for select
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can insert project sprints" on public.project_sprints;
create policy "Project members can insert project sprints"
    on public.project_sprints for insert
    with check (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can update project sprints" on public.project_sprints;
create policy "Project members can update project sprints"
    on public.project_sprints for update
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can delete project sprints" on public.project_sprints;
create policy "Project members can delete project sprints"
    on public.project_sprints for delete
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

alter table public.tasks
    add column if not exists sprint_id uuid references public.project_sprints(id) on delete set null;

create index if not exists idx_tasks_sprint_id on public.tasks(sprint_id);
