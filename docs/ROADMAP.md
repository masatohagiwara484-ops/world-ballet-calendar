# ROADMAP — World Ballet & Opera Calendar (single source of truth)

> **これが最新かつ唯一の実行計画書です。** 散在した古い docs（STRATEGY.md /
> PHASE1_LAUNCH_PLAN.md 等）は背景資料として残しますが、矛盾する場合はこの
> ROADMAP が優先します。方針・ブランドは `CLAUDE.md` の Brand Charter（§2）、
> 日次記録は `reports/day-XX-report.md`。
>
> **This is the current, canonical plan.** Older docs are background only and are
> superseded here on conflict.

Last updated: 2026-12-02

---

## North star / 事業の指針
**Discovery → itinerary → booking, beautifully and trustworthily.** A curated
travel product for the world's ~30–80 greatest ballet & opera houses — not an
Operabase coverage clone. Four moats: **Curation · Trust · Travel · Design.**
(詳細は CLAUDE.md §2 Brand Charter。)

---

## Task backlog & status / タスク一覧と状況

Legend: ✅ done · 🟡 in progress · ⬜ not started · ⏸ deferred (post-traction)

### A. Launch-critical / ローンチ必須
| # | Task | Status | Notes |
|---|------|--------|-------|
| 1 | Verified-dates trust badge | ✅ | `VerifiedDates` on perf page + cards. Shows on `last_verified` (full "dates confirmed" claim) OR `source_url` (precise "listing from the official source" link). Surfaces on real ingested rows. |
| 2 | Affiliate live (`affiliate.ts`) | ⬜ | Code ready; needs network sign-up + IDs. External review pending. |
| 3 | **Data verification & publishing** | 🟡 | Was the "site looks blank" root cause; largely solved 2026-07. ~24 houses now ingest real seasons. Root causes found were almost never extraction quality — they were **wrong listing URLs** (Paris was a 404, Vienna an empty SPA shell) and houses with no combined listing at all (Boston, Houston). Extraction paths now: `jsonld` (Met) · `wp-ajax` (ABT) · `json-api` (NNTT) · `html`+LLM · `extraUrls` (per-production sites). Remaining: publish the pending queue, finish Boston, and the Russian houses (Bolshoi 401). |
| 4 | OG / share images | ✅ | Shipped (root OG fixed). |
| 5 | Email alert MVP | ✅ | `FollowButton` + `/api/follow` + `NewsletterCapture`. |

### B. Fast-follower / ローンチ直後
| # | Task | Status | Notes |
|---|------|--------|-------|
| 6 | Curated "Unmissable this season" rail | ✅ | `CuratedRail` on home; `is_featured` picks first, else falls back to soonest upcoming (one per company). Shows whenever performance data exists. Max 12, typically 4–6. No dedicated page (owner's call). |
| 7 | Venue map / "near me" | ✅ | `/map` explorer + per-house map + geolocation near-me. **Google Maps** primary when `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is set (gold 📍 pins, InfoWindow → house), **Leaflet/CARTO fallback** when not. Renders today (company lat/lng exist). |
| 8 | "Plan the trip" panel | ✅ | `PlanYourTrip` on perf pages (hotels/experiences/tours). Monetizes once #2 IDs land. |

### C. Growth / 集客・成長
| # | Task | Status | Notes |
|---|------|--------|-------|
| 9 | Editorial long-tail SEO | ✅ | `/journal` + `/journal/[slug]`: 5 evergreen articles (travel guides, work explainers, company stories), per-article SEO + Article JSON-LD + sitemap, related-house links, trip/newsletter CTAs. Add more articles over time. |
| 10 | Auto social cards ("this week") | ✅ | `/this-week` page + auto-generated weekly OG card (`renderWeekCard`) + share/download affordances. Merged & deployed. |

### D. Quality & infra / 品質・基盤
| # | Task | Status | Notes |
|---|------|--------|-------|
| 11 | Automated tests / test runner | 🟡 | CI now runs lint + `validate:data` + `ingest:selftest` + production build on every PR (`.github/workflows/ci.yml`, 2026-07-11). Remaining: a real test runner + unit/e2e tests. Visual checks stay manual (`verifier-web`). |
| 12 | Ingestion 403 / automation | 🟡 | Root-caused: DC-IP (Actions/Vercel) gets 403; only the owner's **residential IP + real Chrome** reaches the houses. Plan = daily **owner-Mac** run (`--live`), not a cloud cron. Phased plan below. |
| 13 | People bios | ⬜ | Some placeholders (Day 9). Small effort. |

### E. Deferred (intentional) / 意図的に後回し
i18n · user accounts / favorites · PWA · B2B casting tool — all post-traction.

---

## Now — owner priorities / 現在の優先順位 (2026-11-24)

Work resumed after a three-month pause. The site stayed up; the **data went
stale** (every `last_verified` is June–July, the scheduled crawl last ran
2026-10-15, 23 of 39 houses carry data). The owner's order, which supersedes the
sequencing further down:
3か月の中断から再開。サイトは稼働中だが**データが古い**。以下がオーナー指定の優先順。

| P | Priority | Status | What it means |
|---|----------|--------|---------------|
| P1 | **Fresh data** | 🟡 | New loop: a Claude session on the owner's Mac crawls, repairs broken sources by reading the official site in Chrome, verifies, and asks once before publishing. Protocol: `.claude/skills/season-refresh`. First full crawl ran 2026-12-03 on the Mac (~15 of 37 houses accurate). **Phase 0 (2026-12-03)** fixed the pipeline faults that run exposed — see "Phase 0" under the ingestion plan. Next: re-crawl with the new extractor, then repair the THIN/FAIL houses one by one. Goal: more houses with accurate data before more houses. |
| P2 | **Mobile layout** | 🟡 | 2026-11-24 audit at 390px, 16 routes: fixed search results squeezed beside the Filters button, the contact button overflowing, the calendar opening on a finished month, ended runs listed first in search, doubled `— première` titles, and Japanese-titled works collapsing into one `/works/` page. Remaining: a real-device pass (S4). |
| P3 | **UI/UX review** | 🟡 | 2026-12-02: owner chose design **C** (The Printed Programme) with the function of **B** from three prototypes. Shipped step 1: new palette/fonts site-wide, four-item masthead with search, Cities+Trips merged into one city travel hub (date window → what's on → dated partner links + sticky hotels bar), `/trips` redirects, globe removed. Step 2 (2026-12-02, owner picked option 1 + option 2's Opening-soon tiles): ONE `PerformanceRow` (dates · title · who/where · Tickets + Stay nearby) on home, search, this week, city, company, work and person pages; ONE `CompanyRow` table (ahead · next opening · Season / Trip to city) on /companies, home and /my/companies; Opening soon = compact print tiles; past runs hidden on company/work/person pages; company hero on paper. Step 3 (2026-12-03, owner picked plan 2 layout + plan 1 credits and cast rows): performance page rebuilt — title + when/where, choreography/music/company credits linked to people pages, a 3-step booking desk (seat · stay · journey), and five sections: Nights & cast (run row until per-night casting is ingested), The house (venue, address, directions, map), About the work, Other dates, The same work in other cities. Sticky phone bar with price + Book tickets. Venue addresses added for 38 of 39 houses (`address` in companies.ts — owner to spot-check). Company page: season first, bio after. Step 4 (2026-12-03, owner picked Home 1's layout + Home 2's search and numbers): home rebuilt — promise + travel-style trip search (where · arrive · leave, quick dates) beside 'On stage this week', a numbers strip (houses · performances ahead · cities · every date checked), Opening soon tiles, Where to go (6 cities with Stay), Journal + the Edit; '01/02/03 How it works' removed. City pages accept the traveller's own dates (`?from=&to=`): what's on and every partner link are dated to that stay. Step 6 (2026-12-03, owner chose all four prototypes as tabs): `/calendar` replaced the day grid with four views over the published runs (`src/lib/season.ts`) — Timeline (one bar per run, lanes per city), Openings (only openings and last nights, next four weeks, long runs aside), Busiest weeks (city × week heatmap; a cell opens the week with a dated Hotels CTA, tickets, things to do, flights) and Trips (Thursday→Monday weekends, neighbouring cities ≤ 900 km whose runs overlap; the night strip and each leg are dated hotel links, plus trains/flights). Subscribable feed `/calendar/feed.ics` (one all-day entry per opening and last night; `?kind=`, `?city=`). Trips (2026-12-03, owner chose plan A): dates are required (2–21 nights); optional must-include city, 2 or 3 cities (3 from 5 nights), reach (≤ 700 km / ≤ 1,500 km a hop) and ballet/opera. `planTrips` scores every city order and split of nights by productions whose run covers your nights there, then shorter travel, then the even split; each card lists the booking in travel order (flight in, hotel per stay, train/flight between) beside the tickets. Timeline and heatmap details now open where tapped. Next: companies (7). Per-night cast is gated on the ingestion fix. 2026-12-06 (owner's site review, four items, one at a time): **1 — navigation built:** Home · What's on ▾ · Explore ▾ · Trips · Read ▾ + always-visible search; phones get a bottom tab bar (Home · What's on · Search · Trips · Read). Trips is its own page (`/trip-planner`), the travel-partners page rebuilt as the booking steps in print style. **2 — search built:** a typeahead in the masthead (⌘K) and on /search — "p" offers Paris, Prague, Paris Opera Ballet… grouped as cities, companies, works, performances, artists, from an hourly server-built index ranked in the browser (accents ignored, recent picks remembered); /search opens on Search by city (by region) and Search by company (by city). **3 — motion built (owner chose C over B, 2026-12-06):** pages fade out and in with a hairline while loading, rows and cards rise in as they reach the screen, menus and sheets fade both ways, all on one slow curve; plus GSAP headlines rising line by line, section titles rising on scroll and the home numbers counting up. Reduced motion turns it all off. **4 — day-by-day calendar built (owner chose the drawer, 2026-12-06):** What's on → Calendar opens a drawer from the right over any page (a full-screen sheet on phones; `/calendar/days` is the shareable page): count and filters (when · ballet/opera · region · city) on the left, a month grid (click a day, then a second day — or drag — for the days between; swipe months on phones; owner 2026-12-06: no Range button, no title-card images, Journal images removed too), and the chosen days' performances grouped by day with time, house, status, Details and Tickets. A dot is a published night only; runs without nights are listed apart as 'Running in this period — nights to be confirmed' until the data session publishes nights. **Timeline revised (owner, 2026-12-07):** the month bar stays under the masthead as you scroll down and follows the rows sideways, with the year beside it changing as you go (month labels jump there; arrows on wide screens); the timeline runs to the last night of the latest published run (≥ 4 months, ~240 px a month); each city is a framed tag that travels with you sideways (city · country · runs); a Country filter (only countries with runs in the chosen kind/region, `?country=`) on Timeline, Openings and Busiest weeks. Two horizontal looks (#60/#61) were rejected as hard to read; **the Timeline is now vertical** (owner, 2026-12-07): cities across a sticky header (with the month you are in), months down the side, each run a card from first to last night with its title and dates written across it (ballet filled velvet, opera a paper card with a velvet rule), overlapping runs side by side; a card opens a sheet with tickets and a dated stay. Checked with the design-critique, verifier-web and design_director passes. **Replaced by Compare companies (owner, 2026-12-09, idea ③ of five):** the reader picks up to 10 companies and drags them into their own order; each is one compact strip of lines and dots (run = line first → last night, dot = published night, dashed = nights to be confirmed), titles in a list under the board; region/country narrow what can be added. If it does not earn its place, the Timeline tab is removed. |
| P3a | **Per-night dates, times & cast** (launch blocker) | 🟡 | Owner, 2026-12-03: runs must stop reading as "a show every night" before launch. Every night with date, time and main cast on the performance page (total · remaining, past nights struck, "This production has ended", gone after 60 days), and timeline, busiest weeks, openings, trips and ICS synced to the real nights. The nights already come out of the extractors and are dropped in `collapseProductions()`. Plan + data contract: `docs/features/performance-nights-spec.md`. **Phase 0 shipped 2026-12-03:** migration 010 (owner applies in Supabase), `PerformanceNight` type, nights embedded by the data layer, `src/lib/nights.ts` (+ `nights:selftest` in CI), and "Nights to be confirmed" / "9 of 10 nights left" on lists, the performance page, timeline and heatmap panels, trip cards and the ICS feed. Next: phases 1–4 when data arrives. 2026-12-04: migration 010 confirmed live in Supabase (RLS shows published nights only; the unique-night and status checks verified with a rolled-back test); 011 hardening applied (pinned function search_path, per-query `auth.uid()` in own-row policies, four foreign-key indexes); 001/002 now refuse to run on a database with data. **Phase 1 built 2026-12-04:** the crawl keeps each night (date, time, status, principal cast) and stages it for review; changes to live nights wait beside the approved row; removed nights become pending cancellations; Telegram/terminal show them under 🌙 Nights & cast and publish through one guard (`src/lib/night-review.ts`); migration 012 applied; `npm run audit:nights` for coverage. Owner: first crawl with `--force`. **Phase 2 built 2026-12-04:** the performance page lists every night by month — date, curtain in the city's time, Next / Sold out / Cancelled tags, principal cast as announced (linked when we have the person), a ticket link per night; past and cancelled nights struck through and not clickable, earlier nights folded away; an ended or wholly cancelled production shows a banner, loses its booking desk and sticky bar and is noindexed; the stay and the phone bar follow the next night. **Phase 3 built 2026-12-04:** every view reads the same nights — home / this week / city stays / search count a run only on a real night; the timeline marks each night on its bar; openings and last nights use the real first and last night with curtain time; the heatmap lights a week only if the run plays it; trips count a run only on a night you stay (after the production count, confirmed nights rank before travel distance); the ICS feed is timed in the house's own time zone, with `?nights=1` for every performance. One self-test checks all views against one fixture. **Phase 4 built 2026-12-04:** an ended run's page stays 60 days as the record, then answers a 308 to its work (else its company); ended runs leave the sitemap and the home picks; unknown pages now return a real 404 (the site-wide loading screen had turned every 404 and redirect into a 200); share cards (OG images) render again — their font path pointed at the build machine. Q1 per-night work is code-complete; it shows as soon as the data session publishes nights. |
| P4 | **Affiliate sign-ups** | 🟡 | = M6. GetYourGuide already earns; the other five ids are missing. Prefer one network that carries several brands over five applications. Owner applies (payout account). 2026-12-04: code ready for Travelpayouts (`NEXT_PUBLIC_TP_*`, wraps Booking/Tiqets/Trainline/Welcome Pickups/Airalo; a direct id always wins), every link carries a `placement` sub-id, hotel links dated to the next published night, train legs open the origin→destination route page, eSIM opens the country page; `npm run affiliate:selftest`. Owner steps + env names: `docs/AFFILIATE_SETUP.md`. Travelpayouts account opened (owner, 2026-12-04); its Drive site script now loads site-wide for project verification (`TP_DRIVE_SRC`; auto-conversion to stay off; privacy page updated). Next: verify in the dashboard → generate one link per brand → paste ids in Vercel → redeploy. |
| P5 | **Hands-off operations** | ⬜ | Weekly scheduled refresh (P1 loop) + weekly social pack (P6), each ending in one owner approval. Replaces the launchd plan (ingestion phases 1–4 below). |
| P6 | **Instagram** | 🟡 | Account exists. Everything generated — images from the repo's own renderer (1080×1350, brand tokens) plus caption/hashtags/alt text; the owner's only manual step is posting. Playbook: `docs/features/instagram-social-playbook.md`. **2026-12-04: F1 shipped** — `npm run social:week` (on the Mac) writes `social-posts/week-YYYY-MM-DD/`: carousel PNGs, caption EN/JA, handles, alt text, posting checklist; published rows only, nights rules from `nights.ts`; `social:selftest` in CI. First four weeks planned in playbook §5a. Next: F7/F5 renderers, then fold `social:week` into the P5 weekly run. |

**Telegram (M4) is deferred, not cancelled.** The code is complete and tested;
approval now happens in the Claude session through the same `review:pending
--publish` guard, so Telegram is a notification upgrade for later.
Telegram は後回し（コード完成済み）。承認は Claude セッション内で同じガードを通す。

---

## Launch readiness / ローンチ準備

### MUST — cannot launch without / これが無いとローンチ不可
| # | Task | Status | Notes |
|---|------|--------|-------|
| M1 | Real domain | ✅ | `premierestages.com` bought via Vercel (2026-07-30); **www is the production alias**, apex 308-redirects to it. Set `NEXT_PUBLIC_SITE_URL=https://www.premierestages.com` and redeploy — `NEXT_PUBLIC_*` is inlined at build time, so setting it alone changes nothing. |
| M2 | Publish the verified seasons | 🟡 | = P1. 261 rows live across 23 houses (189 upcoming) but all verified June–July; 16 houses empty. Refresh via `season-refresh`. |
| M3 | Ingestion automation | ⬜ | = P5. Weekly scheduled Claude session on the owner's Mac instead of launchd. The GitHub Actions cron (last run 2026-10-15) was removed on 2026-12-02 — it could not reach most houses from a datacenter IP; the workflow stays runnable by hand. |
| M4 | Telegram approval flow live | ⏸ | **Deferred 2026-11-24** (owner's call) — not launch-blocking now that approval runs in-session. | **Code complete (Day 15):** owner auth on the webhook (`telegram-auth.ts`, fails closed), the shared publish guard both paths now share (`review-guard.ts`), `/pending` + `npm run review:telegram` for the queue on demand, and a paginated Details view. Remaining: the owner's 25-minute account setup (BotFather → Vercel/GitHub env → `setWebhook` → `telegram:check`), then one live send→tap→publish round trip. |
| M5 | Legal pages (privacy · terms · affiliate disclosure) | ✅ | Live at `/privacy` `/terms` `/disclosure` since 2026-08-01, linked from the footer. Owner review still advised (not legal advice). Contact address is the owner's personal Gmail — move to an address on the domain before wide launch. |
| M6 | Affiliate IDs | 🟡 | = P4. GetYourGuide is live; Booking, Tiqets, Trainline, Welcome Pickups and Airalo ids are missing. Applications take time, so start early. |
| M7 | Contact route | ✅ | `/contact` + footer link (2026-07-30). Four pre-filled subjects; the corrections and company/theatre routes are also how a listing relationship with a house can begin. |

### SHOULD — right after launch / ローンチ直後に効く
| # | Task | Notes |
|---|------|-------|
| S1 | SNS accounts + posting | Instagram first — ballet is a visual medium. Do this only **after** M1, or the announced URL goes stale. Channel playbook (Canva tokens, post formats, revenue): `docs/features/instagram-social-playbook.md`. |
| S2 | Verify OG/share cards on real posts | ✅ 2026-12-04: cards were still the pre-redesign dark/Playfair look — now The Printed Programme (paper, Bodoni Moda, Inter), centred for square crops; week card uses real milestones (no run read as nightly); performance card says “Nights to be confirmed”; three page descriptions showed a literal `&rsquo;` in previews; `SITE_URL` fallback now the live domain. Re-check with a real share after deploy (X/LINE/WhatsApp cache old cards for days — use each platform's debugger to refresh). |
| S3 | Search Console + Analytics | Without it there is no signal to improve against. |
| S4 | Mobile device check | Most traffic will be phones; `verifier-web` covers the desktop case only. |
| S5 | Newsletter actually sending | Capture is built; delivery is not wired. |
| S6 | Scheduled `audit:published` | Catches drift in already-live dates — the trust promise. |
| S7 | English titles for JP/DE houses | NNTT publishes Japanese titles; international readers see them raw. |

### NICE TO HAVE — user acquisition / 集客に効く（優先度低）
| # | Task | Notes |
|---|------|-------|
| N1 | More `/journal` articles (5 today) | Compounding SEO; the largest long-term channel. |
| N2 | Outreach to companies & theatres | A house linking back is worth more than any ad. |
| N3 | Ballet media / creator outreach | `/read` already maps 17 outlets. |
| N4 | Japanese UI | Deferred by default; pull forward only if targeting Japan first. |
| N5 | Automated weekly SNS post | 🟡 Pack generation automated (`npm run social:week`, P6); posting stays a manual tap by design until an Instagram Graph API publish path is worth the token handling. |
| N6 | Accounts / favourites | Explicitly post-traction (section E). |

### Sequencing / 進行順
Superseded by **Now — owner priorities** above (P1 → P6). After those: S3
analytics + Search Console, S5 newsletter delivery, then N1/N2 as the growth
levers.

---

## Recently shipped (this work-stream) / 直近の成果
- **#1 Verified-dates badge** — `src/components/shared/VerifiedDates.tsx` (full +
  compact), wired into perf page & list rows; `last_verified`/`source_url` added
  to the `Performance` type.
- **Newsletter popup** — `src/components/audience/NewsletterPopup.tsx`,
  intent-triggered (dwell → scroll/exit-intent), localStorage-gated, global.
- **#6 Curated rail** — `src/components/home/CuratedRail.tsx`, home, above
  "This week."
- **#7 Venue map** — `src/components/map/VenueMap.tsx` + `VenueMapLoader.tsx`,
  `/map` page, per-house map, nav link, gold-pin CSS.

> Note: #1 and #6 now surface on the real performance data in Supabase — the rail
> falls back to upcoming runs when nothing is flagged `is_featured`, and the badge
> shows on `last_verified` OR `source_url`. They still hide gracefully when there
> is genuinely no data. #7 and #9 render immediately (company data + evergreen
> editorial). The remaining "site looks empty" risk is purely about how much
> verified performance data is published (#3 / ingestion ops).

---

## Priority order / 推奨優先順
1. **#3 Data verification & publishing** — more verified rows = a fuller site
   (and more for #1/#6 to show). Ingestion/approval ops — the owner-run
   `--live`/`--local` ingest for the 7 missing houses is the current step.
2. **#2 Affiliate IDs** — turn on revenue once traffic exists.
3. **#12 Ingestion automation** — scale coverage of the curated set.
4. **#11 Tests · #13 bios** — hardening.
5. **Bigger bets** — performance-trip bundle, premium tier, data-model flip.

## Ingestion automation plan / 取り込み自動化計画 (#3 + #12)

**Goal:** a near-hands-off daily loop — crawl once/day, detect new shows + date
changes, confirm in Telegram with a tap, live within minutes. Owner input reduced
to the trust-gate tap plus a save-as ritual for the few houses that block bots.
**目標:** 毎日1回巡回 → 新規/日付変更を検出 → Telegramでタップ承認 → 数分で反映。
人力は「承認タップ」＋割れない少数館の保存のみ。

> **2026-11-24:** phases 1–4 below are replaced by the `season-refresh` loop
> (agent session on the owner's Mac, Chrome for the houses a script cannot
> read). The constraint that follows is why it must run on the Mac.

**Hard constraint / 制約:** a background agent and cloud cron (GitHub Actions,
Vercel) get **403** from major houses — datacenter IP. The **only** machine that
reaches them is the owner's own (residential IP + real Chrome). So the daily job
runs **on the owner's Mac**, never in the cloud. Fetch for a blocked house can't
be fully automated (a real browser session is what defeats the block); everything
*after* fetch — extract → diff → Telegram → publish — already is.

| Phase | Work | Owner or agent | State |
|---|---|---|---|
| 0a | **Fix wrong live dates** (trust #1). `npm run audit:published` lists every PUBLISHED row + provenance + suspicion flags; owner verifies vs official page, agent corrects the flagged ids. | both | tool shipped |
| 0b | **Telegram wiring.** BotFather → token/chat_id/secret → setWebhook. `npm run telegram:check` proves getMe/getChat/getWebhookInfo without sending a message. | owner | tool shipped |
| 1 | **Canary on the Mac.** `npm run ingest -- --source tokyo-ballet --live`. Measures which houses pass `--live` render vs 403 → split into *auto-OK* / *needs-manual*. | owner | ⬜ |
| 2 | **Real-Chrome-profile path** (the human-input-minimizer). Add `CHROME_USER_DATA_DIR` → `launchPersistentContext` in `fetch-browser.ts` so the crawl uses the owner's logged-in profile/fingerprint. Likely converts most *needs-manual* houses back to *auto*. | agent | ⬜ (after P1) |
| 3 | **Daily schedule.** launchd (recommended) / cron on the Mac runs `npm run ingest -- --all --live` each morning → Telegram digest → tap approve. | both | ⬜ |
| 4 | **Minimize the residual manual houses.** One-click Save-As bookmarklet → `.local/<slug>.html`, then `npm run ingest:local -- --all`. Target ≤2–3 min/day. | agent | ⬜ |
| 5 | **Better Telegram confirmation.** Emphasize date-changes, attach an official-page screenshot to the digest, add per-row approve. | agent | 🟡 Day 15 shipped the 🔍 Details view (venue/price/ticket/confidence, 6 per page) and `/pending`; screenshots and per-row approve remain. |
| 6 | **Run the auto-approve path through the shared guard.** `run-ingest.ts` published trusted sources without `review-guard.ts` — the one publish path with no human between the parser and the site. | agent | ✅ Day 15 (review follow-up) |

### Phase 0 — accurate data for more houses / 正確に取れる館を増やす (2026-12-03)

The first full 37-house crawl (2026-12-03) produced accurate full seasons for
~15 houses; the rest failed on pipeline faults, not on the houses. Fixed:
初回の全館クロールで正確だったのは約15館。残りの多くは館側ではなくパイプライン側の不具合。

| Fault in the 12-03 run | Fix |
|---|---|
| 6 houses crashed on `performances_company_id_fkey` (PNB, Washington, Finnish, HK, NDT, Zürich) | `ensureCompany` inserts the company row before its performances |
| `works_slug_key` clash broke production writes | `dedupeWorkSlugs` re-slugs a work whose slug another work owns |
| Ended runs and never-published rows reported as "cancelled" every run | differ ignores both |
| "Load more" clicked 40 times at Paris/NYCB/SFB/Boston | stop after 3 rounds without growth |
| Telegram errors on every house though Telegram isn't used | `INGEST_TELEGRAM=off`, and the first send error turns it off for the run |
| Junk rows (open trainings, talks, advent calendars, guest companies at the Royal Ballet) | shared filters extended; the publish guard now applies company rules |
| Haiku 4.5 missed productions on long pages, drifted titles, merged runs | extractor on `INGEST_MODEL` (default Opus 5.5): company-scoped prompt, existing titles reused, **every row grounded in the page text**, max_tokens chunks split and re-read, refusals logged |
| No way to tell which houses need work | **house health table** (OK/THIN/FAIL/CACHED) + `.reports/health-latest.json`; `--retry` re-crawls only THIN/FAIL |
| Month-per-page calendars (Munich, Vienna) gave December only | `monthUrl` template on a source (set from the real URL in Chrome) |
| 311-row stale queue full of junk | `review:pending -- --tidy` rejects only rows that could never publish |
| No evidence for model choice | `npm run ingest:compare` re-runs saved inputs against several models |

Remaining per-house repairs (need Chrome on the Mac): Met, Bayerische
Staatsoper, Wiener Staatsoper/Staatsballett, Royal Opera, Boston, Royal Swedish,
Zürich, Hungarian, Joffrey, Bolshoi/Mariinsky — tracked in the `season-refresh`
skill, step 3.

New operator tools this stream: `npm run audit:published` (read-only live-date
audit) · `npm run telegram:check` (read-only channel self-check) ·
`npm run review:telegram` (push the pending queue to Telegram) ·
`npm run telegram:selftest` (offline auth + guard proof, runs in CI).

## Bigger bets (from strategy) / 大きな賭け
- **Performance-trip bundle** (ticket + hotel + flight) — the killer travel unit.
  Owner-approved plan (2026-07): Phase 1 = deep-link Trip Bundle Card from venue
  lat/lng + run dates (no inventory, needs #2 IDs) → Phase 2 = honest "from ¥X"
  estimated totals → Phase 3 = bundle builder (premium groundwork).
- **Editorial journal `/journal`** — SEO compounding + curation moat.
- **Premium tier** — follow + alerts + multi-city planner.
- **Data-model flip** — houses push feeds in; B2B "what's on + book" widget.
