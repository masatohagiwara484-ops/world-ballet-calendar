<div align="center">

# première

### *The world's great stages — worth the journey.*

**Discover a performance. Plan the journey. Book the trip.**

🌐 **Live:** [worldballetoperacalender.vercel.app](https://worldballetoperacalender.vercel.app)

[![CI](https://github.com/masatohagiwara484-ops/world-ballet-calendar/actions/workflows/ci.yml/badge.svg)](https://github.com/masatohagiwara484-ops/world-ballet-calendar/actions/workflows/ci.yml)

</div>

---

## What it is

**première** is a curated travel product for the world's greatest ballet & opera
houses. It is where a balletomane discovers a performance *and books the trip
around it* — season calendar, venue maps, verified dates, and trip planning in
one editorial, season-brochure-grade interface.

We are deliberately **not** a coverage aggregator. We win on a curated set of
the world's great houses with perfect accuracy, visible provenance, travel
integration, and design — never on raw volume.

**The four moats:** Curation · Trust · Travel · Design

**Season calendar (`/calendar`)** — four views over the published runs:
Timeline, Openings & last nights, Busiest weeks (city × week) and Trips (the
traveller's dates → 2–3 neighbouring cities, every booking in order). Anyone can
subscribe to every opening and last night at `/calendar/feed.ics`
(`?kind=ballet|opera`, `?city=<slug>`).

## Architecture & repo map

```
src/
  app/          Next.js 14 App Router — routes (calendar, companies, cities,
                performances, works, people, map, journal, this-week, partners),
                API routes, OG image routes, sitemap/robots
  components/   UI — trip search, shared PerformanceRow/CompanyRow, season
                views (season/: timeline · openings · busiest weeks; trips at /trip-planner),
                branded controls (ui/: Picker, Calendar, DateRangeField),
                venue maps, share cards, newsletter capture
  lib/          Core logic — data.ts (Supabase → bundled-dataset fallback),
                types, search, entity graph, season.ts (calendar views + trip
                planner), geo.ts (client-safe city helpers), calendar.ts (.ics),
                OG renderer, telegram, affiliate
  data/         Curated bundled dataset (the "never empty" floor)
scripts/
  ingest/       Ingestion pipeline — fetch/render → extract (feed-first, else
                Haiku) → normalize → resolve → diff → pending + Telegram digest
  seed.ts       Seed Supabase with the curated dataset
supabase/       SQL migrations (schema, entity graph, ingestion tables)
docs/           Current operational docs (see docs/README.md index)
reports/        Daily work records — day-XX-report.md (bilingual EN/JA)
.claude/        Agent definitions & skills (contract-driven, see CLAUDE.md §5)
```

## Data pipeline & trust

```
crawl / operator-saved HTML (--local)
   → extract → normalize → resolve → diff
   → review_status = 'pending'            ← nothing publishes automatically
   → owner approves (Telegram tap / CLI)
   → published + last_verified stamp → site revalidates
```

**Trust policy (absolute):** no fabricated data, ever. An empty state beats a
wrong date. Every published row carries visible provenance (`last_verified`,
`source_url` → the VerifiedDates badge). Operator runbook:
[`docs/INGESTION_SETUP.md`](./docs/INGESTION_SETUP.md).

## Tech stack

Next.js 14 (App Router) · TypeScript · Tailwind CSS · Supabase (PostgreSQL) ·
Leaflet / Google Maps · GSAP · next/og · Vercel

## Getting started

```bash
npm install
cp .env.example .env.local   # or create .env.local — see the table below
npm run dev                  # http://localhost:3000
```

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase (public) — optional; the bundled dataset renders without it |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only writes (seed, ingest, approval webhook) |
| `ANTHROPIC_API_KEY` | LLM extraction in the ingest pipeline |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` / `TELEGRAM_WEBHOOK_SECRET` | Approval flow |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Optional — venue maps upgrade from Leaflet to Google Maps |

### Command reference

The complete `npm run` script list (canonical — keep in sync with `package.json`):

| Command | What it does |
|---|---|
| `dev` / `build` / `start` / `lint` | Next.js develop · production build · serve · ESLint |
| `seed` | Seed Supabase with the curated bundled dataset |
| `validate:data` | Zod-validate the bundled dataset + cross-record integrity (runs in CI) |
| `ingest -- --all --live` | Full ingestion crawl → `pending` rows + Telegram digest |
| `ingest:local -- --source <slug>` | Extract from operator-saved HTML (bypasses 403s) |
| `ingest:selftest` | Diff-engine self-check, no network/DB (runs in CI) |
| `review:pending [-- --publish]` | Terminal review queue for pending rows |
| `review:telegram [-- --slug <s>] [-- --dry]` | Push the current pending queue to Telegram as tappable digests (same as typing `/pending` in the bot DM) |
| `audit:published [-- --slug <s>] [-- --suspicious]` | Read-only trust audit of already-`published` rows (dates/provenance) |
| `telegram:setwebhook [-- --url <origin>] [-- --drop]` | Register the approval webhook, reading the token from `.env.local` (avoids the empty-shell-variable 404) |
| `telegram:check` | Read-only self-check that the Telegram approval channel is wired (getMe/getChat/getWebhookInfo) |
| `telegram:selftest` | Offline check of approval auth + publish guard + message limits (runs in CI) |
| `audit:nights [-- --slug <s>]` | Read-only coverage of per-night data: upcoming runs with nights / times / cast, and nights awaiting review |
| `nights:selftest` | Performance-night rules (past/remaining, stay nights, venue timezone) every view uses (runs in CI) |
| `search:selftest` | Typeahead ranking — prefixes first, cities before companies, no noise from one letter (runs in CI) |
| `calendar:selftest` | Day-by-day calendar — dots only on published nights, runs without nights listed apart, grid and ranges (runs in CI) |
| `affiliate:selftest` | Partner links with no ids / direct ids / Travelpayouts, and hotel dating to the next night (offline; setup: `docs/AFFILIATE_SETUP.md`) |
| `discover:feeds` / `inspect:feed` | Probe houses for official iCal/RSS/JSON feeds · inspect one feed |
| `inspect:dump` | Inspect a saved ingest HTML dump |
| `clean:published` | Maintenance cleanup of published rows |
| `purge:performances` | ⚠️ Destructive: wipe performance rows (re-seed after) |
| `scrape -- --adapter <slug> --fixture` | Adapter debug CLI — run one scraper against its local fixture |

Ops runbook for the ingestion commands: [`docs/INGESTION_SETUP.md`](./docs/INGESTION_SETUP.md).
Every PR runs CI (`.github/workflows/ci.yml`): lint → `validate:data` →
`ingest:selftest` → `telegram:selftest` → `nights:selftest` → `search:selftest` → `calendar:selftest` → build.

## Documentation

| Doc | Content |
|---|---|
| [`CLAUDE.md`](./CLAUDE.md) | Constitution: owner priority, Brand Charter, agents, immutable rules |
| [`docs/ROADMAP.md`](./docs/ROADMAP.md) | **The single execution plan** — backlog, status, priorities |
| [`docs/README.md`](./docs/README.md) | Index of all current operational docs |
| [`docs/DESIGN_SYSTEM.md`](./docs/DESIGN_SYSTEM.md) | Printed Programme tokens, typography, navigation |

---

<div align="center">

# première（日本語）

### *The world's great stages — worth the journey.*

**公演と出会い、旅程を組み、旅を予約する。**

</div>

## これは何か

**première** は、世界最高峰のバレエ・オペラハウスに特化したキュレーション型の
トラベルプロダクトです。バレエファンが公演を発見し、**その公演を中心に旅を予約する**
場所 — シーズンカレンダー、劇場マップ、検証済み日付、旅行プランを、季刊パンフレット
品質のエディトリアルな UI に統合しています。

網羅型アグリゲーターでは**ありません**。厳選された世界最高の劇場群 × 完璧な正確さ ×
可視化された出典 × 旅行統合 × デザインで勝負します。量では戦いません。

**4つの堀:** Curation（キュレーション） · Trust（信頼） · Travel（旅行） · Design（デザイン）

**シーズンカレンダー（`/calendar`）** — 公開済みの公演期間を4つの表示で見せる：
タイムライン、初日と千秋楽、混み合う週（都市×週）、Trips（旅行者の日程 → 近い2〜3都市と
予約の順番）。初日・千秋楽は `/calendar/feed.ics` で購読できる（`?kind=`・`?city=` で絞り込み可）。

## データパイプラインと信頼

```
クロール / オペレーター保存HTML (--local)
   → 抽出 → 正規化 → 名寄せ → 差分
   → review_status = 'pending'      ← 自動公開は一切なし
   → オーナー承認（Telegramタップ / CLI）
   → published + last_verified 付与 → サイト再検証
```

**信頼ポリシー（絶対）:** データの捏造は決して行わない。誤った日付を出すくらいなら
空欄を出す。公開行はすべて出典を可視化（`last_verified` / `source_url` →
VerifiedDates バッジ）。運用手順は [`docs/INGESTION_SETUP.md`](./docs/INGESTION_SETUP.md)
（日本語版: [`docs/INGESTION_SETUP_JA.md`](./docs/INGESTION_SETUP_JA.md)）。

## はじめかた

上記英語セクションの手順・環境変数表と同一です。`npm install` → `.env.local` 作成 →
`npm run dev`。Supabase 未設定でも同梱データセットでサイトは完全に描画されます。

## ドキュメント

- [`CLAUDE.md`](./CLAUDE.md) — 憲法（オーナー優先原則・ブランド憲章・エージェント・不変ルール）
- [`docs/ROADMAP.md`](./docs/ROADMAP.md) — **唯一の実行計画**
- [`docs/README.md`](./docs/README.md) — 現行運用ドキュメントの索引
- 日次記録は `reports/day-XX-report.md`（日英併記）
