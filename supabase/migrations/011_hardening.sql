-- 011: hardening from the Supabase advisors (2026-12-04 audit). No data changes.
--
-- 1. Pin search_path on the two public functions (lint 0011): a caller can no
--    longer shadow a table the function reads by putting its own schema first.
-- 2. Own-row policies evaluate auth.uid() once per query, not once per row
--    (lint 0003). Same rules, same names — only the evaluation changes.
-- 3. Index the foreign keys that had no covering index (lint 0001).
--
-- Idempotent: safe to run again in the SQL editor.

alter function public.set_updated_at() set search_path = public;
alter function public.search_performances(
  text, text, text, text, text, text, text, text, text, date, date, numeric, numeric, integer, integer
) set search_path = public;

drop policy if exists "follows_select_own" on public.follows;
create policy "follows_select_own" on public.follows
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "follows_insert_own" on public.follows;
create policy "follows_insert_own" on public.follows
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "follows_delete_own" on public.follows;
create policy "follows_delete_own" on public.follows
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "subscribers_select_own" on public.subscribers;
create policy "subscribers_select_own" on public.subscribers
  for select to authenticated using (user_id = (select auth.uid()));

create index if not exists subscribers_user_id_idx on public.subscribers (user_id);
create index if not exists idx_performances_venue_id on public.performances (venue_id);
create index if not exists idx_productions_choreographer_id on public.productions (choreographer_id);
create index if not exists idx_productions_director_id on public.productions (director_id);
