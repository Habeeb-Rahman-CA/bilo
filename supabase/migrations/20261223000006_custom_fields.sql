-- Custom Fields per Project & Custom Field Values per Task
-- Supports: text, number, boolean, select, multi_select, date, user, url

alter table public.projects
    add column if not exists custom_fields jsonb default '[]'::jsonb;

alter table public.tasks
    add column if not exists custom_field_values jsonb default '{}'::jsonb;
