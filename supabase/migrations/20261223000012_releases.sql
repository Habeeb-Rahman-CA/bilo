-- Project Releases / Versions Table & Task Release Linkage

create table if not exists public.project_releases (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references public.projects(id) on delete cascade not null,
    user_id uuid references auth.users(id) on delete cascade,
    name text not null,
    status text not null default 'planned' check (status in ('planned', 'in_progress', 'released', 'archived')),
    target_date date,
    released_at timestamp with time zone,
    release_notes text,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_project_releases_project_id on public.project_releases(project_id);

alter table public.project_releases enable row level security;

drop policy if exists "Project members can view project releases" on public.project_releases;
create policy "Project members can view project releases"
    on public.project_releases for select
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can insert project releases" on public.project_releases;
create policy "Project members can insert project releases"
    on public.project_releases for insert
    with check (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can update project releases" on public.project_releases;
create policy "Project members can update project releases"
    on public.project_releases for update
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

drop policy if exists "Project members can delete project releases" on public.project_releases;
create policy "Project members can delete project releases"
    on public.project_releases for delete
    using (
        public.is_project_member(project_id, auth.uid())
        or user_id = auth.uid()
    );

alter table public.tasks
    add column if not exists release_id uuid references public.project_releases(id) on delete set null;

create index if not exists idx_tasks_release_id on public.tasks(release_id);
