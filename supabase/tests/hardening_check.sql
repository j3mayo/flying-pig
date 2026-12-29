-- Healthspan: read-only security check. Run the whole file in the SQL editor; it only reads the catalog and
-- raises an exception naming the first thing that is wrong. Success ends with the notice 'hardening checks passed'.
-- Checks: row level security on, the 4 owner-only docs policies, the 3 own-folder storage policies, the sign-up lock,
-- the attachments bucket limits (20261223), fp_owner_secret owner-only (20261109), and that the service-role-only
-- secret functions are not executable by anon or authenticated.
do $$
declare
  missing text;
begin
  if not (select relrowsecurity from pg_class where oid = 'public.docs'::regclass) then raise exception 'RLS off on public.docs'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.routine_config'::regclass) then raise exception 'RLS off on public.routine_config'; end if;

  select string_agg(p, ', ') into missing from unnest(array['owner select', 'owner insert', 'owner update', 'owner delete']) p
   where not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'docs' and policyname = p
                       and roles = '{authenticated}' and coalesce(qual, with_check) like '%owner = ( SELECT auth.uid()%');
  if missing is not null then raise exception 'docs policy missing or not owner-only: %', missing; end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'docs'
              and policyname not in ('owner select', 'owner insert', 'owner update', 'owner delete')) then
    raise exception 'unexpected extra policy on public.docs';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'routine_config') then
    raise exception 'routine_config must have no policies (service role only)';
  end if;

  select string_agg(p, ', ') into missing from unnest(array['own files read', 'own files write', 'own files delete']) p
   where not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = p
                       and coalesce(qual, with_check) like '%storage.foldername(name))[1] = (( SELECT auth.uid()%');
  if missing is not null then raise exception 'storage policy missing or not own-folder: %', missing; end if;

  if not exists (select 1 from pg_trigger where tgname = 'lock_signups' and tgrelid = 'auth.users'::regclass) then
    raise exception 'sign-up lock trigger missing';
  end if;

  if not exists (select 1 from storage.buckets where id = 'attachments' and not public and file_size_limit = 20971520
                   and allowed_mime_types = array['image/jpeg', 'application/pdf']) then
    raise exception 'attachments bucket limits not set (apply 20261223_attachment_limits.sql)';
  end if;

  if pg_get_functiondef('public.fp_owner_secret(text)'::regprocedure) not like '%auth.users%' then
    raise exception 'fp_owner_secret is not owner-only (apply 20261109_owner_secret_owner_only.sql)';
  end if;

  if has_function_privilege('anon', 'public.fp_secret(text)', 'execute')
     or has_function_privilege('authenticated', 'public.fp_secret(text)', 'execute')
     or has_function_privilege('anon', 'public.fp_set_secret(text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.fp_set_secret(text,text)', 'execute')
     or has_function_privilege('anon', 'public.fp_owner_secret(text)', 'execute') then
    raise exception 'a secret function is executable by anon or authenticated';
  end if;

  raise notice 'hardening checks passed';
end $$;
