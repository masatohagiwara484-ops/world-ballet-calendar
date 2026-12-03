# Performance nights — spec & implementation plan / 公演回データ 仕様と実装計画

Status: **planned, ready to build** (2026-12-03). Owner requirement (Q1): before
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
today's run row and is labelled **"Nights to be confirmed — check the box office"**
everywhere it appears, is drawn hatched/outlined on the timeline, is excluded
from heatmap night counts and is ranked below confirmed nights in Trips. The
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

Migration `supabase/migrations/009_performance_nights.sql`:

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
  cast            jsonb not null default '[]',   -- [{role,name,person_slug?}]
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

- `companies.ts`: add `timezone` (IANA, e.g. `Europe/London`) to every house.
  Used for labelling ("19:30 London time") and for deciding "past" at the venue.
- `src/lib/types.ts`: `PerformanceNight`, `CastCredit`; `Performance.nights?: PerformanceNight[]`.
- `src/lib/data.ts`: `getPerformance(id)` joins nights; list queries attach a
  slim `nights` (date, time, status) so every view can sync; static fallback
  reads `src/data/performance-nights.ts` (empty until data exists).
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

The approval gate is unchanged: nights publish only after owner approval.

## 6. Shared derivation — one source of truth / 同期の仕組み

New pure helpers in `src/lib/nights.ts` (client-safe, no data imports):

- `nightsOf(run)` → confirmed nights (non-cancelled) or `null` (= fallback run).
- `nightState(run, today)` → `{ total, remaining, next, past[], ended }`.
- `hasNightIn(run, from, to)` → true only for a real night in the range
  (falls back to span overlap, flagged `unconfirmed`, when nights are null).
- `isPastNight(night, tz, now)` → venue-local comparison.

Every view calls these instead of reading `start_date/end_date` directly:

| View | Change |
|---|---|
| Performance page | When/where counts; full nights list; struck past nights; ended banner; per-night tickets. |
| Timeline | Bar keeps the run span, plus a tick per night; fallback runs hatched with "nights to be confirmed"; the tapped panel lists upcoming nights with times. |
| Busiest weeks | A cell counts productions with ≥ 1 night that week; the week panel lists the actual nights (`Tue 19:30, Thu 19:30`). |
| Openings | "Opens" = first night with time; "Last night" = final night with time; one-night = single night. |
| Trips | A production counts only if it has a night on a date you stay in that city; the card says `See Giselle — Wed 23 Dec, 19:30`; ties broken by confirmed nights; fallback runs ranked last and flagged. |
| ICS feed | Opening/last-night entries become timed events when times exist; optional `?nights=1` gives one event per night. |
| Home / this week / city | "On stage this week" counts real nights only. |

## 7. Ended & retention / 終演と掲載終了

- `ended` = no remaining night (or `end_date < today` for fallback runs).
- Lists/search/calendar: hidden the day after the last night (today's behaviour).
- Performance page: `ended` banner, CTAs removed, `robots: noindex`, for
  `ENDED_RETENTION_DAYS = 60`.
- After 60 days: 308 to `/works/[slug]` (else `/companies/[slug]`), dropped from
  the sitemap. Data retained as archive.

## 8. Phases & acceptance / フェーズと完了条件

| Phase | Scope | Can start | Done when |
|---|---|---|---|
| 0 | Migration 009, types, `nights.ts`, data layer + empty static fallback, honesty labels on fallback runs | **Now** (no data needed) | Build green; every view shows "nights to be confirmed" for runs without nights; nothing else changes. |
| 1 | Ingestion: keep nights, schemas, diff, guard rules, digest, self-test, `audit:nights` | Now (cloud) — live crawl on the owner's Mac | Self-test covers the 4 cases; a real crawl of one house writes pending nights; guard withholds the bad fixtures. |
| 2 | Performance page: counts, nights list, cast, struck past nights, ended banner | After phase 0 (built against a fixture) | Fixture with past/today/future/cancelled/sold-out nights renders correctly at 390px and desktop; past nights not focusable. |
| 3 | Sync: timeline ticks, heatmap counts, openings times, trips by night, ICS times, home/this week | After phase 0 | Same fixture produces matching counts in every view (one check script compares them). |
| 4 | Ended + retention redirect + sitemap | After phase 2 | A run ended 10 days ago shows the banner; 61 days ago redirects. |

**Launch gate.** Before the public launch, `audit:nights` must show nights for
every upcoming run of the top 10 houses, and every remaining run must carry the
"nights to be confirmed" label. Cast is a bonus, not a gate.

## 9. Order of work once data arrives / データ到着後の手順

1. Owner reports collected data (any format matching §3).
2. Run it through ingestion → pending → owner approval (same gate).
3. Phases 2–4 are already built against the fixture; switching them to real data
   is a data-layer change only.
4. Verify on production: one house end-to-end (page, timeline, heatmap, trips, ICS).
