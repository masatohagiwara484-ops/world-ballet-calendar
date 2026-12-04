# Performance nights — spec & implementation plan / 公演回データ 仕様と実装計画

Status: **Phase 0 shipped** (2026-12-03) — schema, types, data layer, `src/lib/nights.ts`, honesty labels. **Phase 1 built** (2026-12-04) — ingestion keeps nights, stages them for review, publishes only on approval (§5). **Phase 2 built** (2026-12-04) — the performance page lists every night (`src/components/performance/NightsList.tsx` over `nightRows()`), with the ended / cancelled banner. **Phase 3 built** (2026-12-04) — every view reads the same nights: `playsIn` / `runSpan` / `nextOnStage` in `nights.ts` drive the data-layer and search date windows, city stays, timeline ticks, openings (first/last real night with time), the heatmap, trips (a confirmed run counts only on a night you stay; after the production count, confirmed nights rank before travel distance) and the ICS feed (timed in the house's zone; `?nights=1` = one event per night). **Phase 4 built** (2026-12-04) — an ended run keeps its page for 60 days as the record, then answers a real HTTP 308 to its work (else its company); ended runs leave the sitemap. Owner requirement (Q1): before
launch, the site must stop implying that every night inside a run is a
performance. Show every night — date, time and, where the house publishes it, the
main cast — and keep the timeline, heatmap, openings, trips and the ICS feed in
sync with those nights.
ローンチ前の必須修正。「公演期間＝毎晩公演」という表示をやめ、各回の日付・開演時刻・
（可能なら）主要キャストを表示し、タイムライン／ヒートマップ／オープニング／トリップ／
ICS をすべて各回データに同期させる。

---

## 1. Why it is wrong today / 現状の問題

- A `performances` row is a **run** (`start_date → end_date`). Every view draws
  or counts the whole span, so a 3-week run with 8 shows reads as 21 nights.
- The nightly data **already exists during ingestion and is thrown away.** The
  LLM extractor (`scripts/ingest/extract-llm.ts`) and the JSON-LD/iCal/wp-ajax
  extractors emit one row per performance date. `collapseProductions()` in
  `scripts/ingest/run-ingest.ts` (≈ line 586) merges them into runs and keeps only
  `start_date`/`end_date`. That function is the main hook for the fix.
  各回データは抽出段階ですでに取得できており、`collapseProductions()` で期間へ畳まれる際に失われている。

## 2. What the visitor sees / 表示要件

| Requirement (owner) | Behaviour |
|---|---|
| Counts under When/where | `15 performances · 6 remaining` + `Next: Tue 22 Dec, 19:30`. |
| Every night listed | Date, weekday, local start time (city time, labelled), status, main cast, per-night ticket link. |
| Cast if possible | Principal roles only (2–6 names), linked to `/people/[slug]` when resolved. Otherwise `Cast to be announced`. Shows `as announced {date}` from the house. Never a guessed name. |
| Past nights | Struck through, muted, **not clickable** (no ticket link, no hover). |
| All nights over | Banner **"This production has ended"**; booking desk, sticky bar and Tickets CTAs hidden; `noindex`; link to the work page and other productions of the same work. |
| Removal after 1–2 months | `ENDED_RETENTION_DAYS = 60`. After that the URL 308-redirects to the work page (or company page), and the production leaves the sitemap, lists and search. Rows stay in the DB as the archive (needed for "past productions" and people pages later). Hard delete only via an explicit owner-run purge script. |
| Synced views | Timeline, Busiest weeks, Openings, Trips, ICS, home "On stage this week", this-week and city pages all read the same nights. |

**Honesty fallback (runs without nights).** Until a run has nights, it keeps
today's run row and is labelled **"Nights to be confirmed"** (with "check the
box office for the exact nights") everywhere it appears, and is ranked below
confirmed nights in Trips. The
fallback never presents a run date as a confirmed night.
各回データがない公演は「日程未確定」と明示し、確定データより下位に扱う。

## 3. Data contract (collection output) / データ契約

Whatever source produces the data (crawler, LLM, the owner's Mac session), each
production must arrive in this shape. This is the contract the ingestion,
the review guard and the UI build against.

```jsonc
{
  "id": "royal-ballet-nutcracker-2026",     // same id as the run (performances.id)
  "company_slug": "royal-ballet",
  "title": "The Nutcracker",
  "source_url": "https://…",                 // page the nights were read from
  "nights": [
    {
      "date": "2026-12-22",                  // local date at the venue
      "time": "19:30",                       // local 24h start time, null if unpublished
      "status": "scheduled",                 // scheduled | sold_out | cancelled | changed
      "venue": "Main Stage",                 // only if it differs from the run's venue
      "ticket_url": "https://…",             // per-night booking link, optional
      "cast": [                              // optional; principal roles only
        { "role": "Clara", "name": "Anna Rose O'Sullivan" },
        { "role": "The Nutcracker", "name": "Marcelino Sambé" }
      ],
      "cast_announced_on": "2026-12-01",     // when the house published that cast, optional
      "note": "Relaxed performance"          // optional, short
    }
  ]
}
```

Rules: dates are venue-local (no UTC shifting); `time` is never inferred from a
"usual" curtain time; an empty `cast` means "not announced", never "no cast".

## 4. Data model / データモデル

Migration `supabase/migrations/010_performance_nights.sql` (009 was already taken). **Owner: apply it in the Supabase SQL editor** — until then the data layer detects the missing table and runs show "nights to be confirmed". Shape:

```sql
create table performance_nights (
  id              uuid primary key default gen_random_uuid(),
  performance_id  text not null references performances(id) on delete cascade,
  date            date not null,                 -- venue-local
  start_time      time,                          -- venue-local, null = not published
  status          text not null default 'scheduled'
                  check (status in ('scheduled','sold_out','cancelled','changed')),
  venue           text,
  ticket_url      text,
  cast_members    jsonb not null default '[]',   -- [{role,name,person_slug?}] (app field: cast)
  cast_announced_on date,
  note            text,
  source_url      text,
  last_verified   timestamptz,
  content_hash    text not null,
  review_status   text not null default 'pending',
  unique (performance_id, date, start_time)
);
create index on performance_nights (date);
-- RLS: anon may select rows whose review_status = 'published'.
```

- Timezone: `timezoneOf(city, country_code)` in `src/lib/geo.ts` (IANA, e.g.
  `Europe/London`) — derived, so the Supabase `companies` table needs no new
  column. Used for labelling and for deciding "past" at the venue;
  `validate:data` asserts every house resolves.
- `src/lib/types.ts`: `PerformanceNight`, `CastCredit`; `Performance.nights?: PerformanceNight[]`.
- `src/lib/data.ts`: `getPerformances()` embeds published nights
  (`nights:performance_nights(...)`) on every run, so every view syncs from the
  same rows; if the table is missing it retries once without them and stops
  asking. Static fallback reads `src/data/performance-nights.ts` (empty until
  data exists). `/calendar` passes slim nights (date, time, status) to client views.
- `run.start_date / end_date` are **derived** from nights when nights exist
  (first / last non-cancelled night), so old views stay correct.

## 5. Ingestion / 取り込み

1. **Keep the nights in `collapseProductions()`.** While merging same-id rows into
   a run block, push each source row onto `block.nights[]` (date, time, cast,
   status, ticket_url). The gap split (`MAX_RUN_GAP_DAYS`) still decides run
   boundaries; nights follow their block.
2. **Schemas.** Extend the LLM zod schema and prompt with `time`, `status`,
   `cast[]` (principal roles only, verbatim names, no guessing) and teach the
   feed/JSON-LD extractors to read `startDate` times and `performer`.
3. **Night-level diff.** `content_hash` per night; the differ reports
   `added`, `removed`, `cancelled`, `time changed`, `cast announced/changed`.
4. **Review guard (`src/lib/review-guard.ts`, shared by Telegram + terminal).**
   Withhold: a night outside its run's ±1 day window; a start time outside
   10:00–23:30; more than 2 nights on one date at one venue; a run whose night
   count drops by > 50 % in one crawl; a removed night (treated like a
   cancellation — owner must confirm). Cast changes publish only with a source URL.
5. **Digest.** The Telegram/terminal summary gains one line per production:
   `Nutcracker (ROH) · 3 nights added · cast announced for 22–24 Dec`.
6. **Self-test.** `npm run ingest:selftest` gets a fixture with per-night rows,
   a gap split, a time change and a cancelled night.
7. **Coverage audit.** `npm run audit:nights` prints, per house, how many
   upcoming runs have nights, times and cast — the launch gate below.

**As built (2026-12-04).** Migration `012_night_changes.sql` (applied) adds
`change_kind` (`new` | `changed` | `removed`) and `pending_change jsonb`. A change to
a published night is staged in `pending_change` and the live row keeps showing
until approval; a vanished future night is staged as `{status:'cancelled'}`; if
> 50 % of a run's future nights vanish in one crawl they are held. Vanished
*pending* nights are simply deleted. Migration `013_night_privacy.sql` (applied)
gives anon/authenticated column-level SELECT on the public night fields only (RLS
filters rows, not columns, so a staged change on a live row stayed readable), and
adds `rejected_hash` so a rejected change or removal is never re-proposed. An
approval publishes only nights untouched since its digest was sent; a changed
curtain time on a date with one vanished night is a change, not a cancellation. All of it lives in `src/lib/night-review.ts`
(`planNightSync`, `guardNight`, `publishNightsFor`, `rejectNightsFor`), called by
the crawl (`syncNights` in `scripts/ingest/state.ts`), Telegram, the terminal
and auto-approve alike. Auto-approve only adds nights to brand-new runs. The
first crawl after deploy needs `--force` (the page-hash cache skips unchanged
pages). Self-test: `ingest:selftest` (collapse keeps nights) + `nights:selftest`
(time/status/cast parsing, sync plan, guard, hash).

The approval gate is unchanged: nights publish only after owner approval.
Every approval path that publishes nights must `revalidatePath` the run's
`/performances/[id]` and `/calendar`, so counts are never an hour stale.

## 6. Shared derivation — one source of truth / 同期の仕組み

Pure helpers in `src/lib/nights.ts` (client-safe, no data imports; CI-tested by
`npm run nights:selftest`):

- `nightsOf(run)` → confirmed nights (non-cancelled) or `null` (= fallback run).
- `nightState(run, today)` → `{ total, remaining, next, past[], ended }`.
- `hasNightIn(run, from, to)` → true only for a real night in the range
  (falls back to span overlap, flagged `unconfirmed`, when nights are null).
- `isPastNight(night, tz, now)` → venue-local comparison.

Every view calls these instead of reading `start_date/end_date` directly:

| View | Change |
|---|---|
| Performance page | Phase 0: under When, `10 performances · 9 remaining` + `Next: Sat 5 Dec, 14:00`, or a "Nights to be confirmed" link to the Nights section. Phase 2: full nights list, struck past nights, ended banner, per-night tickets. |
| Lists (`PerformanceRow`) | Phase 0: under the dates, `Ballet · 9 of 10 nights left` or `Ballet · Nights to be confirmed` on company, city, work, person, search and this-week pages. |
| Timeline | Bar keeps the run span; a legend says not every date inside a bar is a performance. Phase 0: the tapped panel lists the next nights with times, or "Nights to be confirmed". Phase 3: a tick per night inside confirmed bars. |
| Busiest weeks | Phase 0: the week panel lists each run's nights that week (`Tue 19:30 · Thu 19:30`) or "Nights to be confirmed". Phase 3: a cell counts confirmed runs only when they play that week (fallback runs still count by span, so the map never empties while coverage grows). |
| Openings | "Opens" = first night with time; "Last night" = final night with time; one-night = single night. |
| Trips | Phase 0: each run on a card shows `See it Fri 11 Dec 19:30 · …` for the nights in your stay, or "Nights to be confirmed". Phase 3: `planTrips` counts a confirmed run only if it plays on a night you stay; confirmed nights break ties; fallback runs flagged. |
| ICS feed | Phase 0: each entry's description lists the nights with times, or says not every date is a performance. Phase 3: timed events; optional `?nights=1` gives one event per night. |
| Home / this week / city | "On stage this week" counts real nights only. |

## 7. Ended & retention / 終演と掲載終了

- `ended` = no remaining night (or `end_date < today` for fallback runs).
- Lists/search/calendar: hidden the day after the last night (today's behaviour).
- Performance page: `ended` banner, CTAs removed, `robots: noindex`, for
  `ENDED_RETENTION_DAYS = 60`.
- After 60 days: 308 to `/works/[slug]` (else `/companies/[slug]`), dropped from
  the sitemap. Data retained as archive.

**As built (phase 4):** `ENDED_RETENTION_DAYS` + `pageRetired(p, tz)` in
`nights.ts` — the clock starts at the last real night (else `end_date`), in the
venue's calendar; day 60 still shows the page, day 61 redirects. The redirect is
thrown from `generateMetadata` and the page (`permanentRedirect`). The sitemap
drops a run as soon as it has ended (its page is already noindex). An ended run
without published nights reads "Run closed", never "Nights to be confirmed".
- The root `src/app/loading.tsx` was removed: it wrapped every page in
  Suspense, so the response was committed as **200** before a page could decide —
  every `notFound()` was a soft 404 and every redirect a meta refresh. Without it,
  unknown ids return 404 and retired runs a real 308 with `Location`.
- The performance page is `force-dynamic`: under ISR, Next 14 caches a
  redirect without its `Location` header.

## 8. Phases & acceptance / フェーズと完了条件

| Phase | Scope | Can start | Done when |
|---|---|---|---|
| 0 ✅ | Migration 010, types, `nights.ts`, data layer + empty static fallback, honesty labels on fallback runs | **Now** (no data needed) | Build green; every view shows "nights to be confirmed" for runs without nights; nothing else changes. |
| 1 ✅ | Ingestion: keep nights, schemas, diff, guard rules, digest, self-test, `audit:nights` | Now (cloud) — live crawl on the owner's Mac | Self-test covers the 4 cases; a real crawl of one house writes pending nights; guard withholds the bad fixtures. |
| 2 ✅ | Performance page: counts, nights list, cast, struck past nights, ended banner | After phase 0 (built against a fixture) | Fixture with past/today/future/cancelled/sold-out nights renders correctly at 390px and desktop; past nights not focusable. |
| 3 ✅ | Sync: timeline ticks, heatmap counts, openings times, trips by night, ICS times, home/this week | After phase 0 | Same fixture produces matching counts in every view (one check script compares them). |
| 4 ✅ | Ended + retention redirect + sitemap | After phase 2 | A run ended 10 days ago shows the banner; 61 days ago redirects. |

**Launch gate.** Before the public launch, `audit:nights` must show nights for
every upcoming run of the top 10 houses, and every remaining run must carry the
"nights to be confirmed" label. Cast is a bonus, not a gate.

## 9. Order of work once data arrives / データ到着後の手順

1. Owner reports collected data (any format matching §3).
2. Run it through ingestion → pending → owner approval (same gate).
3. Phases 2–4 are already built against the fixture; switching them to real data
   is a data-layer change only.
4. Verify on production: one house end-to-end (page, timeline, heatmap, trips, ICS).
