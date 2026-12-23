-- Task Dependencies & Relationships Table
-- Supports: blocks, blocked_by, depends_on, related_to, duplicate_of

create table if not exists public.task_dependencies (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references public.projects(id) on delete cascade not null,
    source_task_id uuid references public.tasks(id) on delete cascade not null,
    target_task_id uuid references public.tasks(id) on delete cascade not null,
    relation_type text not null check (relation_type in ('blocks', 'blocked_by', 'depends_on', 'related_to', 'duplicate_of')),
    user_id uuid references auth.users(id) on delete cascade,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    constraint task_dependencies_no_self_link check (source_task_id <> target_task_id),
    constraint task_dependencies_unique_link unique (source_task_id, target_task_id, relation_type)
);

create index if not exists idx_task_dependencies_project_id on public.task_dependencies(project_id);
create index if not exists idx_task_dependencies_source_task_id on public.task_dependencies(source_task_id);
create index if not exists idx_task_dependencies_target_task_id on public.task_dependencies(target_task_id);

alter table public.task_dependencies enable row level security;

drop policy if exists "Project members can view task dependencies" on public.task_dependencies;
create policy "Project members can view task dependencies"
    on public.task_dependencies for select
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can insert task dependencies" on public.task_dependencies;
create policy "Project members can insert task dependencies"
    on public.task_dependencies for insert
    with check (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can delete task dependencies" on public.task_dependencies;
create policy "Project members can delete task dependencies"
    on public.task_dependencies for delete
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );
