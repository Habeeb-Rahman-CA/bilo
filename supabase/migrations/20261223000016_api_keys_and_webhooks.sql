-- Supabase Migration: External API Keys & Webhooks Integration Layer

-- 1. Project API Keys table (stores SHA-256 hash, never raw key)
create table if not exists public.project_api_keys (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references public.projects(id) on delete cascade not null,
    user_id uuid references auth.users(id) on delete cascade,
    name text not null,
    key_prefix text not null,
    key_hash text not null,
    scopes text[] not null default array['projects:read', 'tasks:read', 'tasks:write', 'comments:read', 'comments:write'],
    last_used_at timestamp with time zone,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_project_api_keys_project_id on public.project_api_keys(project_id);
create index if not exists idx_project_api_keys_hash on public.project_api_keys(key_hash);

-- 2. Project Webhooks table
create table if not exists public.project_webhooks (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references public.projects(id) on delete cascade not null,
    user_id uuid references auth.users(id) on delete cascade,
    name text not null,
    url text not null,
    secret text,
    events text[] not null default array['task.created', 'task.updated', 'task.completed', 'task.assigned', 'comment.created'],
    active boolean not null default true,
    last_triggered_at timestamp with time zone,
    last_status_code integer,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_project_webhooks_project_id on public.project_webhooks(project_id);

-- 3. Webhook Delivery Logs table
create table if not exists public.webhook_deliveries (
    id uuid primary key default gen_random_uuid(),
    webhook_id uuid references public.project_webhooks(id) on delete cascade not null,
    project_id uuid references public.projects(id) on delete cascade not null,
    event text not null,
    payload jsonb not null default '{}'::jsonb,
    status_code integer,
    success boolean not null default false,
    error_message text,
    delivered_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_webhook_deliveries_project_id on public.webhook_deliveries(project_id, delivered_at desc);
create index if not exists idx_webhook_deliveries_webhook_id on public.webhook_deliveries(webhook_id, delivered_at desc);

-- 4. Enable RLS
alter table public.project_api_keys enable row level security;
alter table public.project_webhooks enable row level security;
alter table public.webhook_deliveries enable row level security;

-- 5. RLS Policies (Owners & Admins manage API keys and webhooks)
drop policy if exists "Admins can view project API keys" on public.project_api_keys;
drop policy if exists "Admins can manage project API keys" on public.project_api_keys;

create policy "Admins can view project API keys"
  on public.project_api_keys for select
  using (public.has_project_permission(project_id, auth.uid(), 'manage_members'));

create policy "Admins can manage project API keys"
  on public.project_api_keys for all
  using (public.has_project_permission(project_id, auth.uid(), 'manage_members'))
  with check (public.has_project_permission(project_id, auth.uid(), 'manage_members'));

drop policy if exists "Members can view project webhooks" on public.project_webhooks;
drop policy if exists "Admins can manage project webhooks" on public.project_webhooks;

create policy "Members can view project webhooks"
  on public.project_webhooks for select
  using (public.has_project_permission(project_id, auth.uid(), 'view_project'));

create policy "Admins can manage project webhooks"
  on public.project_webhooks for all
  using (public.has_project_permission(project_id, auth.uid(), 'manage_members'))
  with check (public.has_project_permission(project_id, auth.uid(), 'manage_members'));

drop policy if exists "Members can view webhook deliveries" on public.webhook_deliveries;
drop policy if exists "Contributors can insert webhook deliveries" on public.webhook_deliveries;

create policy "Members can view webhook deliveries"
  on public.webhook_deliveries for select
  using (public.has_project_permission(project_id, auth.uid(), 'view_project'));

create policy "Contributors can insert webhook deliveries"
  on public.webhook_deliveries for insert
  with check (public.has_project_permission(project_id, auth.uid(), 'create_task'));
