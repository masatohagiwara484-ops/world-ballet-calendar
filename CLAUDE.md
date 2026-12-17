# première — World Ballet & Opera Calendar

## 0. Owner priority / オーナー優先原則（最重要）

**The owner's explicit instructions in the conversation ALWAYS override this file.**
CLAUDE.md is the default when no instruction is given — never a reason to slow down
or reinterpret what the owner asked for.
**オーナーの明示的な指示は常に本ファイルに優先する。** CLAUDE.md は指示がないときの
デフォルトに過ぎない。

## 1. What this is / プロダクト定義

**première** is where a balletomane discovers a performance *and books the trip
around it* — a curated travel product for the world's greatest ballet & opera
houses. Not an Operabase coverage clone: we win on ~30–80 houses with perfect
accuracy, design, trust, and travel — never on raw volume.
カレンダーではなく **「発見 → 旅程 → 予約」を最も美しく信頼できる形で繋ぐ旅行プロダクト**。
量では戦わず、厳選＋深さで勝つ。

- **Tagline:** *The world's great stages — worth the journey.*
- **Live:** https://www.premierestages.com
- **Plan:** `docs/ROADMAP.md` is the single execution plan. Daily records: `reports/day-XX-report.md`.

## 2. Brand Charter — première / ブランド憲章

Four moats / 4つの堀: **Curation · Trust · Travel · Design.**

Quality is defined by our own standards, not by reference to other brands
（品質基準は自前の行動基準で定義する。他社ブランド名の借用はしない）:

1. **Never a wrong date.** Provenance is visible (`last_verified`/`source_url` →
   VerifiedDates badge). Empty state > wrong date. Fabricated data: never.
2. **Every surface feels like a printed programme.** 全UIは上質な公演プログラムの
   質感 — The Printed Programme (2026-12): paper `#F3EEE6`/`#FBF8F3`, ink `#191714`,
   velvet accent `#6E1E2B`, brass hairline `#A07A3F` (decoration only), flat print
   surfaces with ink rules, Bodoni Moda (display) + Inter (UI). Tokens live in
   `tailwind.config.ts` (`stage`=paper, `ivory`=ink, `gold`=velvet) — the palette
   may still be tuned there. (Spec: `docs/DESIGN_SYSTEM.md`.)
3. **Motion is slow and soft, and has purpose.** Things arrive in ~0.6s and settle,
   leave a little quicker (~0.35s), on one curve (tokens `duration-in/out`, `ease-soft`
   in `tailwind.config.ts`; `--dur-in/--ease-soft` in `globals.css`). Pages fade out and
   in, rows and cards rise in as they reach the screen (`data-reveal`), menus and
   sheets fade both ways — `src/components/motion/MotionProvider.tsx`; headlines and
   section titles rise, numbers count up — `StageEffects.tsx`, `CountUp.tsx` (GSAP). Never decorative
   (no shimmer, glow or ambient loops). `prefers-reduced-motion` always respected.
4. **Branded controls only.** No OS-native `<select>` or date inputs anywhere —
   use `src/components/ui/` (`Picker`, `Calendar`, `DateRangeField`).
5. **Editorial voice, not aggregator voice.** Confident, restrained, a curator.
   Never over-promise scale while the catalogue is curated. No dead "Coming Soon"
   pages in public nav.

## 3. Tech stack & commands

Next.js 14 (App Router) · TypeScript · Tailwind · Supabase (PostgreSQL) ·
Leaflet/Google Maps · GSAP · Vercel (push → auto deploy).

```bash
npm run dev / build / lint            # develop · verify production build
npm run validate:data                 # bundled-dataset integrity check
npm run seed                          # load curated companies/performances
npm run ingest -- --all --live        # crawl → write pending + Telegram digest
npm run ingest:local -- --source <slug>  # extract from browser-saved HTML (no 403)
npm run ingest:selftest               # diff-engine self-check
npm run telegram:selftest             # approval auth + publish guard, offline
npm run nights:selftest               # performance-night rules every view uses
npm run search:selftest               # typeahead ranking ("p" → Paris first)
npm run calendar:selftest             # day-by-day calendar: a dot is a published night
npm run audit:nights                  # per-house coverage of nights / times / cast
npm run review:pending [-- --publish] # terminal review queue
npm run review:telegram               # same queue, pushed to Telegram (= /pending)
```

Full command table: `README.md`. Every PR runs CI (`.github/workflows/ci.yml`:
lint → validate:data → ingest:selftest → telegram:selftest → nights:selftest → search:selftest → calendar:selftest → build) — keep it green.

Ingestion ops runbook: `docs/INGESTION_SETUP.md`. The routine refresh is the
`season-refresh` skill — it runs on the owner's Mac (cloud containers cannot
reach the houses or Supabase) and ends in one owner approval. The `review_status` gate is
absolute: nothing publishes without owner approval (Telegram or `--publish`).

**Approval is authenticated AND guarded.** The webhook checks two independent
things: the Telegram secret header (the call is from Telegram) *and* the sender's
user id against `TELEGRAM_CHAT_ID` / `TELEGRAM_ALLOWED_USER_IDS` (the owner is the
one publishing) — `src/lib/telegram-auth.ts`, fails closed. Every approval path
then publishes through `src/lib/review-guard.ts`, which withholds cancellations,
implausible dates and non-performance rows. Telegram and the terminal must never
diverge on what an approval means — change the shared module, not one caller.

## 4. Environment variables

| Var | Where |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel + `.env.local` |
| `SUPABASE_SERVICE_ROLE_KEY` | GitHub Secrets + Vercel (server) + `.env.local` — never client-side |
| `ANTHROPIC_API_KEY` | GitHub Secrets + `.env.local` (Haiku extraction) |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` / `TELEGRAM_WEBHOOK_SECRET` | approval flow — `CHAT_ID` doubles as the owner identity |
| `TELEGRAM_ALLOWED_USER_IDS` | optional — comma-separated approver allowlist for a shared review group |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | optional — Google Maps for venue maps, else Leaflet |

## 5. Agents / エージェント

Roster = the five definitions in `.claude/agents/` (contract-driven: mission,
file boundaries, frozen contracts, definition of done):
`backend_engineer` · `frontend_engineer` · `design_director` · `code_reviewer` · `sre_devops`.

- **Model: do not pin.** Agents inherit the session model — always the best
  available. モデルは明示指定しない（セッション継承＝常に最高性能）。
- Non-trivial changes get a `code_reviewer` pass before shipping; UI changes are
  visually verified (`verifier-web` skill) — "compiles" is not "renders".

## 6. Immutable rules / 不変ルール

1. **Trust:** no fabricated data, ever; the approval gate stays between crawl and site.
2. **Day Reports** (`reports/day-XX-report.md`) are bilingual — English first, then 日本語.
3. **`docs/ROADMAP.md` is the only plan.** Update it when priorities change; don't
   spawn parallel plan documents.

## 7. Read — Ballet media directory / 読む — バレエメディア一覧

A curated directory of the world's leading ballet & opera publications, rendered as
**text-only outbound-link cards**. A goodwill curation surface — we link out, never
reproduce third-party content. Spec + phased plan: `docs/features/journal-media-directory-spec.md`;
discovery/decisions: `docs/features/journal-media-directory-IMPLEMENTATION_NOTES.md`.

- **Where it lives:** route **`/read`** (`src/app/read/page.tsx`, nav label "Read").
  Card `src/components/read/MediaSourceCard.tsx`; filter rail
  `src/components/read/MediaFilterRail.tsx`; select/facet logic `src/lib/media.ts`;
  data + `MediaSource` type `src/data/media-sources.ts`. *(Distinct from `/journal`,
  the hand-written editorial layer.)*
- **Geography model — reuses performances' geo-filter.** `country` uses première's
  exact identifiers (full name + lowercase ISO `country_code`, same as `Company`);
  filter state is **URL query params** (`?region=…&country=…`), mirroring the
  `/search` `FilterRail` pattern. `region` is a directory-local grouping (première
  has no site-wide region enum). `international` sources always surface in a separate
  "Global" bucket when a filter is active, so a worldwide outlet is never hidden.
- **Hard legal guardrails (P0 — do not violate):** ① **text/CSS only** — brand is a
  monogram via `GradientArt`/`design.ts`; never fetch/embed a publisher logo, favicon,
  article image or `og:image`. ② **self-authored blurbs** — never the publisher's own
  tagline verbatim. ③ every card is one anchor with `target="_blank"
  rel="noopener noreferrer"` + an "External ↗" affordance. ④ "External media"
  labelling marks these as independent third parties, not première properties.
- **How to add a source (no code changes):**
  1. Append one `MediaSource` entry to `mediaSources` in `src/data/media-sources.ts`.
  2. Required fields: `id` (unique kebab-case), `name`, `url`, `region` (a `MediaRegion`),
     `country` (full name matching première's model, or `""` if truly global),
     `country_code` (lowercase ISO alpha-2, or `""`), `scope`
     (`international` also appears in the Global bucket), `languages` (ISO 639-1),
     `type` (tags), `blurb` (owner's own words), `status` (`ok` | `verify`).
  3. Run `npm run validate:data` — it asserts valid url, region/scope/status enums,
     non-empty blurb, unique ids, and reports `verify` + new-country entries. Green = done;
     `/read` renders the new card automatically.

## 8. Season calendar & trips / シーズンカレンダーと旅程

- **Runs, not nights.** A performance row is a RUN (`start_date` → `end_date`).
  Not every night inside a run has a performance — never present a run date as a
  confirmed night. Published nights (date, local time, status, cast) live in
  `performance_nights` (migration 010) and arrive on `Performance.nights`; every
  view reads them through `src/lib/nights.ts` (`nightsOf`, `nightState`,
  `nightsIn`, `hasNightIn`, `nightsLabel`) — never ad hoc. A run without nights
  is labelled "Nights to be confirmed". Spec: `docs/features/performance-nights-spec.md`.
  公演データは「期間」であり各回の日程ではない。期間内の毎晩公演があるとは表示しない。
- **Navigation** (`src/components/layout/Navbar.tsx`): Home · What's on ▾ (calendar
  views, This week) · Explore ▾ (Cities, Companies, Map) · Trips · Read ▾ (Journal,
  Ballet media) + an always-visible search. Phones: a bottom tab bar (Home · What's on ·
  Search · Trips · Read); bottom-fixed bars sit at `bottom-[var(--tabbar)]`.
- **`/calendar`** (`src/app/calendar/page.tsx`) = three tabs over `prepareRuns()`
  in `src/lib/season.ts`: Timeline + Busiest weeks (client, `components/season/Interactive.tsx`,
  detail opens where tapped), Openings (server, `components/season/SeasonViews.tsx`).
- **Day-by-day calendar** (What's on → Calendar): `DayCalendar` (`src/components/calendar/`)
  over the pure `src/lib/day-calendar.ts`. Any internal link to `/calendar/days` opens it as a
  right-side drawer (`CalendarDrawer`, runs from `/api/calendar-runs`, hourly); the page
  `/calendar/days?from=&to=&kind=&region=&city=` is its shareable twin. Click a day, then a second day
  (or drag) for the span between; filters by kind, region, city. **A dot is a published
  night** — runs without nights are listed apart as "Running in this period — Nights to be
  confirmed" (`runsToConfirm`, via `playsIn`).
- **`/trip-planner`** (main tab "Trips"; `?view=trips` on /calendar redirects here) =
  `planTrips()`: dates required (2–21 nights); optional must-include city,
  2/3 cities, reach, ballet/opera; booking list in travel order. `/partners` explains
  the booking steps from the `tripBundle()` registry.
- **ICS feed:** `/calendar/feed.ics` — one event per opening / last night (timed in the house's zone when the curtain is published, else all-day); `?nights=1` = one event per published night.
- **Search:** one typeahead (`src/components/search/Typeahead.tsx`) in the masthead (⌘K) and on
  `/search`. The index (cities, companies, works, live runs, artists) is built server-side by
  `src/lib/search-index-server.ts` → `/api/search-index` (hourly) and ranked in the browser by the
  client-safe `src/lib/search-index.ts`. `/search` with no query shows `BrowseDirectory`
  (search by city · search by company). Live runs and counts go through `playsIn`.
- **Date windows mean real nights:** every "on stage between these dates" filter (data layer, search, city stays, heatmap, trips) goes through `playsIn` in `src/lib/nights.ts` — never a raw span overlap.
- **Client-safe helpers:** client components import city helpers from `src/lib/geo.ts`,
  never `lib/cities.ts` (it pulls in the data layer). Pass slimmed runs to client views.
- Every partner link: `rel="noopener noreferrer sponsored"` + the disclosure line.

## 9. Server cost (Vercel CPU) / サーバー負荷のルール

The site runs on a metered CPU budget. These keep it low — follow them when adding
pages, APIs or features. 新機能を追加するときも以下を守る。

- **Middleware is not active.** The root `middleware.ts` is ignored because the app lives under
  `src/` (Next 14 only loads `src/middleware.ts`); the browser Supabase client refreshes sessions
  itself. Don't move it into `src/` casually — it would run on every matched request. If it is ever
  enabled, its matcher already skips `/api/*`, OG cards, robots, sitemap and the ICS feed, and it
  skips anonymous visitors. A new API that needs the signed-in user (e.g. posting to the journal)
  creates its own client with `src/lib/auth/server.ts` (route handlers can write refreshed cookies).
- **Cache headers only on user-independent answers.** `public, s-maxage=…` is on
  `/api/companies`, `/api/companies/[slug]`, `/api/performances` (200s only). Never copy
  it onto an endpoint that reads cookies, a session, or returns per-user data — the CDN
  would serve one visitor's answer to another. ログインユーザー固有のAPIにはキャッシュヘッダーを付けない。
- **Prefer ISR** (`revalidate = 3600`) for new public pages and OG cards; `force-dynamic` only
  when the answer truly differs per request.
- **`/performances/[id]` stays `force-dynamic`:** Next 14.2's ISR cache drops the `Location`
  of a retired run's 308. Revisit only after a Next upgrade fixes that. It reads just its own
  run and the runs ahead (`getPerformanceById`, `getPerformancesEndingFrom`) — keep it that way
  when adding sections; don't go back to loading every run.
- **robots.ts** disallows endpoints no page uses. An API a page fetches must not live under a
  disallowed path (`/api/companies`, `/api/performances`, `/api/suggest`, `/api/search?`, …).
  `src/hooks/useCompanies.ts` fetches `/api/companies` and `/api/performances` but is unused —
  if a page starts using it, drop those two lines from robots.ts.
