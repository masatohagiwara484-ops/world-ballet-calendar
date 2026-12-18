-- 014 — last_checked: the date we last compared a published run with the
-- house's official listing and found it still matching.
--
-- `last_verified` (003) moves only when the owner approves a change, so a run
-- the crawl re-confirms every week kept a months-old date and read as stale.
-- `last_checked` moves on EVERY confirmation:
--   • the crawl reads the official page and the run is unchanged (or only its
--     price moved, which refreshes in place),
--   • the official page is byte-identical to the last good read (cache hit),
--   • the owner approves the run (Telegram or `review:pending --publish`).
-- It never changes what is published — it only records that we looked.
-- The site shows it as "Checked against the official site · <date>" and
-- withholds runs not checked for 90 days (src/lib/freshness.ts).
--
-- Backfill: the best evidence we already hold — the later of the approval
-- stamp and the crawl's last sighting (006 last_seen_at).
--
-- Idempotent: safe to run again in the SQL editor.

alter table public.performances
  add column if not exists last_checked timestamptz;

update public.performances
   set last_checked = greatest(last_verified, last_seen_at)
 where last_checked is null
   and review_status = 'published'
   and greatest(last_verified, last_seen_at) is not null;
