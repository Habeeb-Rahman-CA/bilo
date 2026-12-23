-- Supabase Migration: Server-Side RBAC Permission Matrix Enforcement
-- Enforces the owner / admin / member / viewer permission matrix at the PostgreSQL RLS & trigger level.
--
-- Permission Matrix:
--   Action              | Owner | Admin | Member | Viewer
--   --------------------+-------+-------+--------+-------
--   view_project        |  YES  |  YES  |  YES   |  YES
--   create_task         |  YES  |  YES  |  YES   |  NO
--   delete_task         |  YES  |  YES  |  NO    |  NO
--   manage_workflow     |  YES  |  YES  |  NO    |  NO
--   manage_members      |  YES  |  YES  |  NO    |  NO
--   delete_project      |  YES  |  NO   |  NO    |  NO
--   transfer_ownership  |  YES  |  NO   |  NO    |  NO

-- 1. Role resolution helpers (uuid & text overloads)
create or replace function public.get_project_role(p_id uuid, u_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if p_id is null or u_id is null then
    return null;
  end if;

  if exists (select 1 from public.projects where id = p_id and user_id = u_id) then
    return 'owner';
  end if;

  select pm.role into v_role
  from public.project_members pm
  where pm.project_id = p_id and pm.user_id = u_id
  limit 1;

  return v_role;
end;
$$;

create or replace function public.get_project_role(p_id text, u_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if p_id is null or u_id is null then
    return null;
  end if;

  if exists (select 1 from public.projects where id::text = p_id and user_id = u_id) then
    return 'owner';
  end if;

  select pm.role into v_role
  from public.project_members pm
  where pm.project_id::text = p_id and pm.user_id = u_id
  limit 1;

  return v_role;
end;
$$;

-- 2. Permission check helpers (uuid & text overloads)
create or replace function public.has_project_permission(p_id uuid, u_id uuid, perm text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  v_role := public.get_project_role(p_id, u_id);
  if v_role is null then
    return false;
  end if;

  case perm
    when 'view_project' then
      return v_role in ('owner', 'admin', 'member', 'viewer');
    when 'create_task' then
      return v_role in ('owner', 'admin', 'member');
    when 'delete_task' then
      return v_role in ('owner', 'admin');
    when 'manage_workflow' then
      return v_role in ('owner', 'admin');
    when 'manage_members' then
      return v_role in ('owner', 'admin');
    when 'delete_project' then
      return v_role = 'owner';
    when 'transfer_ownership' then
      return v_role = 'owner';
    else
      return false;
  end case;
end;
$$;

create or replace function public.has_project_permission(p_id text, u_id uuid, perm text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  v_role := public.get_project_role(p_id, u_id);
  if v_role is null then
    return false;
  end if;

  case perm
    when 'view_project' then
      return v_role in ('owner', 'admin', 'member', 'viewer');
    when 'create_task' then
      return v_role in ('owner', 'admin', 'member');
    when 'delete_task' then
      return v_role in ('owner', 'admin');
    when 'manage_workflow' then
      return v_role in ('owner', 'admin');
    when 'manage_members' then
      return v_role in ('owner', 'admin');
    when 'delete_project' then
      return v_role = 'owner';
    when 'transfer_ownership' then
      return v_role = 'owner';
    else
      return false;
  end case;
end;
$$;

grant execute on function public.get_project_role(uuid, uuid) to authenticated, service_role;
grant execute on function public.get_project_role(text, uuid) to authenticated, service_role;
grant execute on function public.has_project_permission(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.has_project_permission(text, uuid, text) to authenticated, service_role;

-- 3. Atomic Owner-Only Ownership Transfer RPC
create or replace function public.transfer_project_ownership(p_project_id uuid, p_new_owner_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_current_owner uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  if not public.has_project_permission(p_project_id, v_caller, 'transfer_ownership') then
    raise exception 'Permission denied: only the project owner can transfer ownership';
  end if;

  if p_new_owner_id is null or p_new_owner_id = v_caller then
    raise exception 'Invalid target owner';
  end if;

  select user_id into v_current_owner from public.projects where id = p_project_id;

  -- Update project primary owner
  update public.projects
  set user_id = p_new_owner_id, updated_at = timezone('utc'::text, now())
  where id = p_project_id;

  -- Demote previous owner to admin
  if v_current_owner is not null then
    insert into public.project_members (project_id, user_id, role)
    values (p_project_id, v_current_owner, 'admin')
    on conflict (project_id, user_id) do update set role = 'admin';
  end if;

  -- Promote new owner to owner
  insert into public.project_members (project_id, user_id, role)
  values (p_project_id, p_new_owner_id, 'owner')
  on conflict (project_id, user_id) do update set role = 'owner';

  return true;
end;
$$;

grant execute on function public.transfer_project_ownership(uuid, uuid) to authenticated, service_role;

-- 4. Triggers to prevent privilege escalation via UPDATE
create or replace function public.enforce_project_owner_transfer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is distinct from old.user_id then
    if auth.uid() is not null and not public.has_project_permission(old.id, auth.uid(), 'transfer_ownership') then
      raise exception 'Permission denied: only the project owner can transfer ownership';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_project_owner_transfer on public.projects;
create trigger trg_enforce_project_owner_transfer
  before update on public.projects
  for each row
  execute function public.enforce_project_owner_transfer();

create or replace function public.enforce_task_soft_delete_permission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Moving a task to trash (setting deleted_at) or restoring requires delete_task permission
  if (old.deleted_at is null and new.deleted_at is not null)
     or (old.deleted_at is not null and new.deleted_at is null) then
    if auth.uid() is not null and new.project_id is not null
       and not public.has_project_permission(new.project_id, auth.uid(), 'delete_task') then
      raise exception 'Permission denied: only project owners and admins can delete or restore tasks';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_task_soft_delete_permission on public.tasks;
create trigger trg_enforce_task_soft_delete_permission
  before update on public.tasks
  for each row
  execute function public.enforce_task_soft_delete_permission();

-- 5. Tighten RLS Policies on public.projects
drop policy if exists "Users can view projects they own or belong to" on public.projects;
drop policy if exists "Owners and admins can update projects" on public.projects;
drop policy if exists "Owners can delete projects" on public.projects;

create policy "Users can view projects they own or belong to"
  on public.projects for select
  using (public.has_project_permission(id, auth.uid(), 'view_project'));

create policy "Owners and admins can update projects"
  on public.projects for update
  using (public.has_project_permission(id, auth.uid(), 'manage_members'))
  with check (public.has_project_permission(id, auth.uid(), 'manage_members'));

create policy "Owners can delete projects"
  on public.projects for delete
  using (public.has_project_permission(id, auth.uid(), 'delete_project'));

-- 6. Tighten RLS Policies on public.project_members
drop policy if exists "Members can view project membership" on public.project_members;
drop policy if exists "Owners and admins can add project members" on public.project_members;
drop policy if exists "Owners and admins can update project members" on public.project_members;
drop policy if exists "Owners and admins can delete project members" on public.project_members;

create policy "Members can view project membership"
  on public.project_members for select
  using (public.has_project_permission(project_id, auth.uid(), 'view_project'));

create policy "Owners and admins can add project members"
  on public.project_members for insert
  with check (
    (
      public.has_project_permission(project_id, auth.uid(), 'manage_members')
      and (role <> 'owner' or public.has_project_permission(project_id, auth.uid(), 'transfer_ownership'))
    )
    or (
      user_id = auth.uid()
      and role in ('member', 'viewer')
    )
    or (
      user_id = auth.uid()
      and role = 'owner'
      and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid())
    )
  );

create policy "Owners and admins can update project members"
  on public.project_members for update
  using (
    public.has_project_permission(project_id, auth.uid(), 'manage_members')
    and (role <> 'owner' or public.has_project_permission(project_id, auth.uid(), 'transfer_ownership'))
  )
  with check (
    public.has_project_permission(project_id, auth.uid(), 'manage_members')
    and (role <> 'owner' or public.has_project_permission(project_id, auth.uid(), 'transfer_ownership'))
  );

create policy "Owners and admins can delete project members"
  on public.project_members for delete
  using (
    (
      public.has_project_permission(project_id, auth.uid(), 'manage_members')
      and role <> 'owner'
    )
    or (
      user_id = auth.uid()
      and role <> 'owner'
    )
  );

-- 7. Tighten RLS Policies on public.workflows
drop policy if exists "Members can view project workflows" on public.workflows;
drop policy if exists "Members can manage project workflows" on public.workflows;
drop policy if exists "Owners and admins can insert project workflows" on public.workflows;
drop policy if exists "Owners and admins can update project workflows" on public.workflows;
drop policy if exists "Owners and admins can delete project workflows" on public.workflows;

create policy "Members can view project workflows"
  on public.workflows for select
  using (public.has_project_permission(project_id, auth.uid(), 'view_project'));

create policy "Owners and admins can insert project workflows"
  on public.workflows for insert
  with check (public.has_project_permission(project_id, auth.uid(), 'manage_workflow'));

create policy "Owners and admins can update project workflows"
  on public.workflows for update
  using (public.has_project_permission(project_id, auth.uid(), 'manage_workflow'))
  with check (public.has_project_permission(project_id, auth.uid(), 'manage_workflow'));

create policy "Owners and admins can delete project workflows"
  on public.workflows for delete
  using (public.has_project_permission(project_id, auth.uid(), 'manage_workflow'));

-- 8. Tighten RLS Policies on public.tasks
drop policy if exists "Members can view project tasks" on public.tasks;
drop policy if exists "Members can manage project tasks" on public.tasks;
drop policy if exists "Contributors can insert project tasks" on public.tasks;
drop policy if exists "Contributors can update project tasks" on public.tasks;
drop policy if exists "Owners and admins can delete project tasks" on public.tasks;

create policy "Members can view project tasks"
  on public.tasks for select
  using (
    (project_id is not null and public.has_project_permission(project_id, auth.uid(), 'view_project'))
    or (project_id is null and user_id = auth.uid())
  );

create policy "Contributors can insert project tasks"
  on public.tasks for insert
  with check (
    (project_id is not null and public.has_project_permission(project_id, auth.uid(), 'create_task'))
    or (project_id is null and user_id = auth.uid())
  );

create policy "Contributors can update project tasks"
  on public.tasks for update
  using (
    (project_id is not null and public.has_project_permission(project_id, auth.uid(), 'create_task'))
    or (project_id is null and user_id = auth.uid())
  )
  with check (
    (project_id is not null and public.has_project_permission(project_id, auth.uid(), 'create_task'))
    or (project_id is null and user_id = auth.uid())
  );

create policy "Owners and admins can delete project tasks"
  on public.tasks for delete
  using (
    (project_id is not null and public.has_project_permission(project_id, auth.uid(), 'delete_task'))
    or (project_id is null and user_id = auth.uid())
  );

-- 9. Tighten RLS Policies on public.task_comments (viewers are read-only)
drop policy if exists "Members can view task comments" on public.task_comments;
drop policy if exists "Members can insert task comments" on public.task_comments;
drop policy if exists "Authors or project members can delete task comments" on public.task_comments;

create policy "Members can view task comments"
  on public.task_comments for select
  using (exists (
    select 1 from public.tasks t
    where t.id = task_id and public.has_project_permission(t.project_id, auth.uid(), 'view_project')
  ));

create policy "Members can insert task comments"
  on public.task_comments for insert
  with check (exists (
    select 1 from public.tasks t
    where t.id = task_id and public.has_project_permission(t.project_id, auth.uid(), 'create_task')
  ));

create policy "Authors or project members can delete task comments"
  on public.task_comments for delete
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.tasks t
      where t.id = task_id and public.has_project_permission(t.project_id, auth.uid(), 'delete_task')
    )
  );
