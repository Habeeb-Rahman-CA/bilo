-- GitHub / GitLab Development Integration metadata on public.tasks
-- Stores branch, PR/MR number & status, commit SHA, CI status, and deployment status

alter table public.tasks
    add column if not exists git_links jsonb default '{}'::jsonb;
