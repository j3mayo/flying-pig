-- Healthspan: baseline schema (record only).
-- Rebuilt on 2026-12-15 from read-only queries of the live catalog (pg_attribute, pg_constraint,
-- pg_policies, pg_proc, pg_trigger, storage.buckets, information_schema grants). It records what
-- the live migrations init_docs_store, autoconfirm_single_user, app_files, drop_unused_app_files and
-- routine_config_for_coach left behind, so the repo can rebuild the database. Schema only: no rows,
-- no keys, no Vault secrets. Keys, the secret readers and the push trigger are in 20261108.
-- Every statement is guarded or recreates the same object, so running it on the live database (in one transaction)
-- leaves it as it is. Checked against the live catalog again on 2026-12-23 (read-only): tables, columns, indexes,
-- the 4 docs policies, 3 storage policies, docs_touch, lock_signups, claim_docs and their triggers all match.

-- ---------- public.docs: every app document, key (coll, id)
create table if not exists public.docs (
  owner      uuid default auth.uid() references auth.users(id) on delete cascade,
  coll       text not null,
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  version    integer not null default 1,
  updated_at timestamptz not null default now(),
  constraint docs_pkey primary key (coll, id)
);
create index if not exists docs_owner_idx on public.docs using btree (owner);
alter table public.docs enable row level security;

-- owner-only access for signed-in users (the service role bypasses RLS)
drop policy if exists "owner select" on public.docs;
create policy "owner select" on public.docs for select to authenticated
  using (owner = (select auth.uid()));
drop policy if exists "owner insert" on public.docs;
create policy "owner insert" on public.docs for insert to authenticated
  with check (owner = (select auth.uid()));
drop policy if exists "owner update" on public.docs;
create policy "owner update" on public.docs for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists "owner delete" on public.docs;
create policy "owner delete" on public.docs for delete to authenticated
  using (owner = (select auth.uid()));

-- updated_at on every write; version goes up by 1 on every UPDATE (including the update branch of
-- an upsert). An INSERT keeps the column default, 1.
create or replace function public.docs_touch() returns trigger
language plpgsql set search_path to '' as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.version := old.version + 1; end if;
  return new;
end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before insert or update on public.docs
  for each row execute function public.docs_touch();

-- the app listens for changes through Realtime
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;

-- ---------- single-user auth: the first account is the only one
create or replace function public.lock_signups() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if (select count(*) from auth.users) >= 1 then
    raise exception 'Signups are closed';
  end if;
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  return new;
end $$;
revoke all on function public.lock_signups() from public, anon, authenticated;
grant execute on function public.lock_signups() to service_role;
drop trigger if exists lock_signups on auth.users;
create trigger lock_signups before insert on auth.users
  for each row execute function public.lock_signups();

-- rows written before the owner existed become the owner's
create or replace function public.claim_docs() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  update public.docs set owner = new.id where owner is null;
  return new;
end $$;
revoke all on function public.claim_docs() from public, anon, authenticated;
grant execute on function public.claim_docs() to service_role;
drop trigger if exists claim_docs on auth.users;
create trigger claim_docs after insert on auth.users
  for each row execute function public.claim_docs();

-- ---------- attachments: private bucket, each user only in their own folder (<uid>/...)
insert into storage.buckets (id, name, public) values ('attachments', 'attachments', false)
  on conflict (id) do nothing;
drop policy if exists "own files read" on storage.objects;
create policy "own files read" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = ((select auth.uid()))::text);
drop policy if exists "own files write" on storage.objects;
create policy "own files write" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = ((select auth.uid()))::text);
drop policy if exists "own files delete" on storage.objects;
create policy "own files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = ((select auth.uid()))::text);

-- ---------- routine_config: prompts for the scheduled coach tasks (service role only)
create table if not exists public.routine_config (
  key        text primary key,
  body       text not null,
  note       text,
  updated_at timestamptz not null default now()
);
alter table public.routine_config enable row level security;
revoke all on table public.routine_config from anon, authenticated;
comment on table public.routine_config is
  'Shared prompts for scheduled tasks. Read only by the coach tasks via the Supabase connector. Not exposed to the app (RLS on, no policies, no grants to anon/authenticated).';
