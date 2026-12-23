-- Project Planning Layer: Goals, Milestones, and Task/Epic Milestone Linkage
-- Connects: Project -> Goals -> Roadmap -> Milestones -> Epics -> Stories/Tasks -> Execution

-- 1. Project Goals Table
create table if not exists public.project_goals (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references public.projects(id) on delete cascade not null,
    user_id uuid references auth.users(id) on delete cascade,
    title text not null,
    description text,
    status text not null default 'planned', -- planned, in_progress, achieved, at_risk, cancelled
    color text not null default '#06b6d4',
    target_date date,
    position integer not null default 0,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_project_goals_project_id on public.project_goals(project_id);

alter table public.project_goals enable row level security;

drop policy if exists "Project members can view project goals" on public.project_goals;
create policy "Project members can view project goals"
    on public.project_goals for select
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can insert project goals" on public.project_goals;
create policy "Project members can insert project goals"
    on public.project_goals for insert
    with check (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can update project goals" on public.project_goals;
create policy "Project members can update project goals"
    on public.project_goals for update
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can delete project goals" on public.project_goals;
create policy "Project members can delete project goals"
    on public.project_goals for delete
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

-- 2. Project Milestones Table
create table if not exists public.project_milestones (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references public.projects(id) on delete cascade not null,
    goal_id uuid references public.project_goals(id) on delete set null,
    user_id uuid references auth.users(id) on delete cascade,
    title text not null,
    description text,
    status text not null default 'planned', -- planned, active, completed, delayed
    color text not null default '#8b5cf6',
    owner text,
    start_date date,
    target_date date,
    position integer not null default 0,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_project_milestones_project_id on public.project_milestones(project_id);
create index if not exists idx_project_milestones_goal_id on public.project_milestones(goal_id);

alter table public.project_milestones enable row level security;

drop policy if exists "Project members can view project milestones" on public.project_milestones;
create policy "Project members can view project milestones"
    on public.project_milestones for select
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can insert project milestones" on public.project_milestones;
create policy "Project members can insert project milestones"
    on public.project_milestones for insert
    with check (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can update project milestones" on public.project_milestones;
create policy "Project members can update project milestones"
    on public.project_milestones for update
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can delete project milestones" on public.project_milestones;
create policy "Project members can delete project milestones"
    on public.project_milestones for delete
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

-- 3. Link Tasks & Epics to Milestones and Parent Tasks (Epic -> Story -> Subtask)
alter table public.tasks
    add column if not exists milestone_id uuid references public.project_milestones(id) on delete set null;

alter table public.tasks
    add column if not exists parent_id uuid references public.tasks(id) on delete set null;

create index if not exists idx_tasks_milestone_id on public.tasks(milestone_id);
create index if not exists idx_tasks_parent_id on public.tasks(parent_id);
