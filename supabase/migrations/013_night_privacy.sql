-- 013 — performance_nights: public reads see only the approved columns.
--
-- RLS (010) already limits anon/authenticated to rows with review_status =
-- 'published'. But a published row can carry a STAGED change (012:
-- pending_change, change_kind) — an unapproved cast or curtain time — and RLS
-- filters rows, not columns. So the public roles get column-level SELECT on
-- exactly what the site renders (src/lib/data.ts NIGHT_FIELDS); the review
-- columns stay server-side (service role only).
--
-- Also: rejected_hash — a staged change the owner rejected is remembered, so the
-- next crawl does not ask the same question again (src/lib/night-review.ts).
--
-- Idempotent.

alter table public.performance_nights
  add column if not exists rejected_hash text;

revoke all on table public.performance_nights from anon, authenticated;

grant select (
  id,
  performance_id,
  date,
  start_time,
  status,
  venue,
  ticket_url,
  cast_members,
  cast_announced_on,
  note,
  source_url,
  last_verified
) on table public.performance_nights to anon, authenticated;
