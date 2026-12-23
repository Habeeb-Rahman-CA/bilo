-- Saved Views table for persisting custom filter, sort, grouping, and column presets

create table if not exists public.saved_views (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references public.projects(id) on delete cascade,
    user_id uuid references auth.users(id) on delete cascade,
    name text not null,
    filters jsonb not null default '{}'::jsonb,
    sort_by text not null default 'created_at',
    sort_order text not null default 'desc' check (sort_order in ('asc', 'desc')),
    group_by text not null default 'none',
    visible_columns text[] default '{}',
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_saved_views_project_id on public.saved_views(project_id);
create index if not exists idx_saved_views_user_id on public.saved_views(user_id);

alter table public.saved_views enable row level security;

drop policy if exists "Users can view their saved views" on public.saved_views;
create policy "Users can view their saved views"
    on public.saved_views for select
    using (
        user_id = auth.uid()
        or (project_id is not null and public.is_project_member(project_id, auth.uid()))
    );

drop policy if exists "Users can insert their saved views" on public.saved_views;
create policy "Users can insert their saved views"
    on public.saved_views for insert
    with check (user_id = auth.uid());

drop policy if exists "Users can update their saved views" on public.saved_views;
create policy "Users can update their saved views"
    on public.saved_views for update
    using (user_id = auth.uid());

drop policy if exists "Users can delete their saved views" on public.saved_views;
create policy "Users can delete their saved views"
    on public.saved_views for delete
    using (user_id = auth.uid());
