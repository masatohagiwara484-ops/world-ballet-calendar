-- 012: staged changes to published nights.
--
-- A NEW night is simply a pending row. But a night that is already published
-- (on the site) must stay exactly as it is until the owner approves a change —
-- a cast announcement, a new curtain time, or the house dropping the night.
-- The crawl writes such a change into pending_change instead of touching the
-- live fields; approval applies it, rejection clears it.
-- Spec: docs/features/performance-nights-spec.md (Phase 1).
--
-- Idempotent: safe to run again in the SQL editor.

alter table public.performance_nights
  add column if not exists change_kind text,
  add column if not exists pending_change jsonb;

alter table public.performance_nights
  drop constraint if exists performance_nights_change_kind_check;
alter table public.performance_nights
  add constraint performance_nights_change_kind_check
  check (change_kind is null or change_kind in ('new', 'changed', 'removed'));

-- The review queue reads "everything awaiting a decision" per run.
create index if not exists idx_performance_nights_awaiting
  on public.performance_nights (performance_id)
  where review_status = 'pending' or pending_change is not null;
