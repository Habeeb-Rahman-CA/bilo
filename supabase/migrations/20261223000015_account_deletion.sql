-- Supabase Migration: Self-Service Account Deletion RPC
-- Allows an authenticated user to permanently delete their own account and associated personal data.

create or replace function public.delete_current_user_account()
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- Clean up user-owned records in public schema (ON DELETE CASCADE handles child tables)
  delete from public.project_members where user_id = v_uid;
  delete from public.projects where user_id = v_uid;
  delete from public.ideas where user_id = v_uid;
  delete from public.user_profiles where id = v_uid;

  -- Delete the auth user record (cascades remaining references)
  delete from auth.users where id = v_uid;

  return true;
end;
$$;

grant execute on function public.delete_current_user_account() to authenticated, service_role;
