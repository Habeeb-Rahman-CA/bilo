-- Soft-delete / Trash support on public.tasks

alter table public.tasks
    add column if not exists deleted_at timestamp with time zone;

create index if not exists idx_tasks_deleted_at on public.tasks(deleted_at);
