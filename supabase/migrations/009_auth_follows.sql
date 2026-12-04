-- 009: link follows/subscribers to Supabase Auth, additively.
--
-- Anonymous email capture via /api/follow (service-role, see src/lib/audience.ts)
-- must keep working exactly as today — user_id is nullable, and the existing
-- write path is untouched. This migration only adds the optional linkage so
-- an authenticated visitor's own follows can be read/written under RLS from
-- their session, without requiring an account to use the site.

alter table public.follows
  add column if not exists user_id uuid references auth.users(id) on delete cascade;

alter table public.subscribers
  add column if not exists user_id uuid references auth.users(id) on delete cascade;

create index if not exists follows_user_id_idx on public.follows (user_id);

-- Policies use (select auth.uid()) so it is evaluated once per query, and are
-- dropped first so this file is safe to re-run (see also 011_hardening).
-- Authenticated users may read/write only their own rows. Anonymous writes
-- (service-role, bypasses RLS) and the weekly digest's email-keyed reads
-- (also service-role) are unaffected.

drop policy if exists "follows_select_own" on public.follows;
create policy "follows_select_own" on public.follows
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "follows_insert_own" on public.follows;
create policy "follows_insert_own" on public.follows
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "follows_delete_own" on public.follows;
create policy "follows_delete_own" on public.follows
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- subscribers: authenticated users may read only their own row (so the
-- browser client can check "am I already on the list").
drop policy if exists "subscribers_select_own" on public.subscribers;
create policy "subscribers_select_own" on public.subscribers
  for select to authenticated
  using (user_id = (select auth.uid()));
