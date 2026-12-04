# Ingestion — Operator Setup Runbook

The autonomous ingestion + Telegram approval system is **built**. This is the
owner-only checklist to switch it on. Nothing publishes without your approval.

## Pipeline at a glance

```
GitHub Actions (every 2 days)  scripts/ingest/run-ingest.ts
  discover → fetch → extract (feed-first, else Haiku) → normalize → resolve
  → diff → write review_status='pending'  → Telegram digest per company
Telegram tap (Approve/Reject)  POST /api/telegram/webhook
  → flips pending → published (+ last_verified) → revalidates the site
```

Cost is near-zero: feeds never call the model, an unchanged page (content-hash
cached) is skipped, and only changed HTML pages spend one `claude-haiku-4-5`
call (~$0.025). Realistic spend at 10–15 houses is **< $1–2/month**.

## 1. Supabase (new project)

1. Create a new Supabase project.
2. SQL editor → run, in order:
   `002_rebuild_schema.sql` → `003_entity_graph.sql` → `004_ingestion.sql`.
3. Copy the **Project URL**, **anon key**, and **service-role key**.

## 2. Environment variables

| Variable | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel + `.env.local` | public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel + `.env.local` | public |
| `SUPABASE_SERVICE_ROLE_KEY` | **GitHub Secrets** + Vercel (server) + `.env.local` | NEVER the browser/anon path |
| `ANTHROPIC_API_KEY` | GitHub Secrets + `.env.local` | set a monthly budget + usage alert |
| `TELEGRAM_BOT_TOKEN` | GitHub Secrets + Vercel | from @BotFather |
| `TELEGRAM_CHAT_ID` | GitHub Secrets + Vercel | your numeric id (e.g. @userinfobot) |
| `TELEGRAM_WEBHOOK_SECRET` | Vercel | random string; passed to setWebhook |
| `INGEST_MODEL` | `.env.local` (optional) | extraction model, default `claude-opus-5-5`; compare first with `npm run ingest:compare` |
| `INGEST_EFFORT` | `.env.local` (optional) | `low` / `medium` (default) / `high` |
| `INGEST_TELEGRAM` | `.env.local` (optional) | `off` = no Telegram sends from a crawl |
| `INGEST_DEBUG` | shell (optional) | `1` = save each source's model input to `scripts/ingest/.debug/` |

## 3. Seed + verify

```bash
npm run seed            # load the 25 curated companies / ~155 performances
npm run validate:data   # must be green
```

The live site reads `review_status='published'` rows (seed rows default to
published), so the catalogue is populated immediately and is never empty.

## 4. Telegram bot

1. Create a bot via **@BotFather** → `TELEGRAM_BOT_TOKEN`.
2. Get your numeric **chat_id** (e.g. message @userinfobot).
3. Open the DM with your bot and press **Start** once — a bot cannot message a
   user who has never started it.
4. Choose a random `TELEGRAM_WEBHOOK_SECRET` (`openssl rand -hex 32`).
5. After the code is **deployed to the URL you are registering**, register the
   webhook:

```bash
npm run telegram:setwebhook          # reads .env.local; --url to override the origin
```

6. Confirm the whole chain: `npm run telegram:check` (read-only; sends nothing).

> **Why not a raw curl?** `curl ".../bot${TELEGRAM_BOT_TOKEN}/setWebhook"` expands
> a **shell** variable, but the token lives in `.env.local`, which only Node reads.
> In a normal terminal it expands to nothing, the URL becomes
> `api.telegram.org/bot/setWebhook`, and Telegram replies a bare
> `{"ok":false,"error_code":404,"description":"Not Found"}` — which reads like a
> broken endpoint when the real cause is an empty token. The npm script uses the
> same `.env.local` as every other command here, and keeps the token out of your
> shell history. (Raw curl still works if you paste the literal token in.)

### Two independent checks guard every tap

- **`X-Telegram-Bot-Api-Secret-Token`** — proves *Telegram* called the webhook.
- **Sender identity** — proves *the owner* tapped. `callback_query.from.id` (and
  `message.from.id`) must appear in `TELEGRAM_CHAT_ID`, or in the comma-separated
  `TELEGRAM_ALLOWED_USER_IDS` if review ever moves to a shared group. **Both
  unset ⇒ nobody is authorised** — the check fails closed, so a half-configured
  deploy refuses approvals rather than accepting them from anyone.

The secret alone was never enough: it says a request came from Telegram, not who
pressed the button. See `src/lib/telegram-auth.ts`.

> ⚠️ **Before deploying this, check what `TELEGRAM_CHAT_ID` actually holds in
> Vercel.** It is now read as a *user* id. In the 1:1 bot DM that is the same
> number as the chat id, so nothing changes — but a **group/supergroup id is
> negative** and will never match a sender, so every tap would answer "Not
> authorised." That is the intended fail-closed behaviour; the fix is to set the
> owner's own numeric id, or list the approvers in `TELEGRAM_ALLOWED_USER_IDS`.

### Reviewing from the chat

| In Telegram | What happens |
|---|---|
| **✅ Approve all** | publishes the batch through the shared guard, revalidates the affected pages, alerts followers |
| **🚫 Reject all** | marks every pending row `rejected`, resets the source's trust streak |
| **🔍 Details** | expands the digest in place — venue, exact run, price, ticket link, per-row confidence — paged 6 at a time, with **↩︎ Summary** to go back |
| **🔎 Open source** | opens the house's official listing to verify before approving |
| type **`/pending`** | pushes the current review queue as digests, on demand |
| type **`/help`** | what the bot can do |

**Approve is not a blind publish.** Every path that writes `published` — the tap,
`npm run review:pending -- --publish`, and the crawl's earned auto-approve — runs
`src/lib/review-guard.ts`, which withholds three classes of row and reports what
it withheld:

| Withheld | Why |
|---|---|
| `cancelled` | a cancellation is confirmed by hiding the row, not by publishing it |
| implausible dates | year-0026 rows, and "runs" longer than 200 days (two engagements merged in error) |
| non-performance | costume sales, guided tours, open classes (`src/lib/ingest-filters.ts`) |

`npm run telegram:selftest` proves all of this offline — no bot, no DB, no
network — and runs in CI on every PR.

## 5. Sources

Pick the initial **10–15 houses** and fill their rows in `docs/SOURCES.md`
(listing URL, feed, affiliate, robots/ToS). **Check each robots.txt + Terms** —
prefer official feeds/affiliate APIs; mark `forbidden` so the crawler skips.

Register each source in `scripts/ingest/run-ingest.ts` → `SOURCES`:

```ts
'royal-ballet': { companySlug: 'royal-ballet', url: '<listing-url>', kind: 'ical' },
// kind: 'ical' | 'rss' | 'jsonld'  → deterministic, no LLM
// kind: 'html'                     → Haiku extraction (or attach a CSS `adapter`)
```

The three existing CSS adapters (`royal-ballet`, `paris-opera-ballet`,
`wiener-staatsoper`) are HTML templates; copy one for a CSS-stable site.

Optionally pre-seed `ingest_sources` rows with `robots_ok`/`tos_ok`. A source
earns `auto_approve` automatically after **3** consecutive clean human
approvals (any reject resets it); date-changes and cancellations always stay
manual regardless.

## 5b. Ingestion tiers & 30-house routing (first-principles)

**The one hard constraint is trust: never publish a wrong date.** Everything
below is derived from it. A house is routed to the *most deterministic tier it
allows*, because a parser cannot hallucinate a date but a model can. Reliability
and cost both rank **A > B > C** — always try to promote a house up a tier.

| Tier | How | Fetch | Extract | Confidence | Cost |
|---|---|---|---|---|---|
| **A · Feed** | Official structured data | plain fetch *or* render | deterministic parse (`ical`/`rss`/`jsonld`/`wp-ajax`) | 1.0 | ~free |
| **B · Render + LLM** | JS listing, no feed | headless Chrome (real UA) | one Haiku call, hash-cached | 0.85 | ~$0.025/changed page |
| **C · Operator-local** | 403/SPA blocks even the Mac's Chrome | owner saves the page in their **own** browser → `scripts/ingest/.local/<slug>.html` | same as its kind | as above | manual save |

Two guardrails make even Tier B safe to auto-run: (1) **plausibility validators**
reject implausible rows before they reach the queue (e.g. a run spanning >200
days is two merged engagements, not one show); (2) **the human approval gate** —
nothing publishes without a Telegram tap. Tier A still passes the same gate.

**Fetch rule of thumb:** a `jsonld` house whose plain `fetch` 403s (Cloudflare/
Akamai bot wall) should carry `render: true` — headless Chrome clears the wall,
then the JSON-LD is parsed out of the rendered HTML deterministically (still no
model call). This is exactly how `metropolitan-opera` is wired.

### Current routing of the target houses

Status legend: ✅ verified extracting · ⚠️ registered, needs a live check ·
🔧 known issue (see below) · ⬜ not yet registered.

**Tier A — deterministic feed**
- ✅ `american-ballet-theatre` — `wp-ajax` (replicates the site's own calendar POST)
- ✅ `metropolitan-opera` — `jsonld` + `render:true` (renders past the 403, parses JSON-LD)

**Tier B — render + LLM** (all `kind:'html', render:true`)
- ✅ `royal-ballet` · `royal-opera` (one RBO site, split by `hotFilter`)
- ✅ `new-york-city-ballet` · `san-francisco-ballet` (SF: graph-link FK, see below)
- ✅ `hamburg-ballett` · `stuttgart-ballet` · `bayerische-staatsoper`
- ⚠️ `wiener-staatsoper` · `wiener-staatsballett`
- ⚠️ `teatro-alla-scala` · `royal-danish-ballet` · `dutch-national-ballet`
- ⚠️ `national-ballet-of-canada` · `australian-ballet`
- ⚠️ `tokyo-ballet` · `new-national-theatre-tokyo`
- ⚠️ `teatro-colon` · `opera-australia`
- 🔧 `paris-opera-ballet` · `opera-national-de-paris` — render returns a listing-
  less shell (SPA/consent wall): 0 booking-links, identical HTML for both URLs.
  Needs a live diagnostic (`waitForSelector`, or promote to Tier C).

**Runway to ~30:** the remaining seats are new Tier-B rows (a real what's-on URL
is all that's needed) or Tier-A promotions where a house exposes a feed. Add one
house at a time, run it alone (`npm run ingest -- --source <slug> --live`),
confirm the digest, then leave it in `--all`.

### Known issues & their blast radius

- **Stale ghost rows (`…-0026`/`…-0027`)** — an *old* year-parse bug wrote slugs
  with a stripped century. The parser is fixed (`fixLowYear`/`withFixedYear` in
  `scripts/scrapers/normalize.ts`), so **no new ghosts are created**; the current
  crawl only sees them as "missing" and the 2-miss debounce is cleaning them out.
  They can be purged directly — see `npm run` purge below. **No real show is at
  risk** (the debounce holds genuine absences too).
- **`works_slug_key` duplicate + FK** (Royal, SF) — the same work (e.g. *Manon*)
  is minted with a fresh `work_id` per company crawl, colliding on the unique
  `slug`. The listing still publishes: the writer falls back to storing the
  performance **without** graph links (the site doesn't yet query them). A proper
  fix is shared cross-company work resolution — deferred, no data loss today.

## 6. Run it

**Weekly on the Mac (the current workflow — Telegram not required):**

```bash
npm run review:pending -- --tidy                               # clear junk that can never publish
INGEST_DEBUG=1 INGEST_TELEGRAM=off npm run ingest -- --all --live
# → read the "house health" table: OK / THIN / FAIL / CACHED
npm run ingest -- --retry --live --force                       # after fixing THIN/FAIL sources only
npm run review:pending -- --fresh                              # review what this crawl confirmed
npm run review:pending -- --fresh --publish                    # after the owner's yes
```

The health table is also written to `scripts/ingest/.reports/health-latest.json`;
`--retry` reads it. Full protocol: `.claude/skills/season-refresh/SKILL.md`.

- Manual: GitHub → Actions → **Ingest** → Run workflow (or `npm run ingest -- --all --live`).
- Scheduled: every 2 days (`.github/workflows/ingest.yml`).
- Dry run offline: `npm run ingest -- --all --fixture` (writes nothing).
- Diff self-check: `npm run ingest:selftest`.
- Telegram logic self-check: `npm run telegram:selftest`.

You'll get one Telegram digest per company per run. Tap **✅ Approve all** /
**🚫 Reject all**. Approved rows appear on the site within minutes (the webhook
revalidates `/`, `/search`, the company, and the touched work/people/performance
pages).

### Reviewing outside a run

A crawl only sends a digest for the changes *it* just found. To review whatever
is sitting in the queue right now:

```bash
npm run review:telegram                          # every house with pending rows
npm run review:telegram -- --slug royal-ballet   # one house
npm run review:telegram -- --dry                 # count only, sends nothing
```

…or just type **`/pending`** in the bot DM, which runs the identical code path
(`src/lib/pending-digest.ts`) with no terminal at all. Each house has one
standing batch (`pending:<slug>`), so re-asking refreshes that house's digest
instead of accumulating dead ones.

`npm run review:pending` remains the terminal equivalent, and both paths publish
through the same guard — nothing is only-approvable from one surface.

### Nights & cast (performance_nights)

Every crawl also stages the **individual nights** (date, local time, status,
principal cast) of each run — needs migrations 010, 012 and 013. They follow the same
gate: new nights wait as `pending`; a change to a published night is stored as
`pending_change` beside the live row (the site keeps showing the approved
version); a published night that disappears from the house's page becomes a
pending cancellation, and if more than half of a run's future nights vanish in
one crawl they are held as a likely broken page. The digest shows them under
**🌙 NIGHTS & CAST**; approving a house publishes its nights through
`src/lib/night-review.ts` (date within the run ±1 day, curtain 10:00–23:30, ≤ 2
nights a date). Auto-approve only ever adds nights to new runs — any change to a
live run's nights goes to the owner.

- **First crawl after the nights deploy: add `--force`** (`npm run ingest -- --all --live --force`).
  Unchanged pages are otherwise skipped by the page-hash cache, so their nights
  would never be staged.
- Coverage: `npm run audit:nights` — per house, upcoming runs with nights, times
  and cast, plus what is awaiting review (the launch gate in the spec).

## 7. `--local` — the Mac / browser-saved HTML path (recommended for launch)

Most major houses return **403 to any datacenter IP** (GitHub Actions, Vercel),
so the scheduled crawl can't reach them — this is the root cause of the site
looking empty (ROADMAP #3 / #12). The fix is to let **your own browser** fetch
the page (residential IP, logged in, fully JS-rendered) and feed that HTML to the
exact same pipeline. Nothing is fabricated and nothing publishes without your
Telegram approval — only the *fetch* step changes.

**Per company (≈30 seconds each):**

1. Open the house's what's-on page in Chrome/Safari.
   - Don't know the URL? Run `npm run ingest:local -- --source <slug>` with no
     file saved — it prints the exact URL and the filename to use.
2. **File → Save As →** "Webpage, HTML Only" (Chrome) / "Page Source" (Safari).
3. Save it as `scripts/ingest/.local/<slug>.html` (e.g. `tokyo-ballet.html`).
4. Run the ingest:
   ```bash
   npm run ingest:local -- --source tokyo-ballet   # just this house
   npm run ingest:local -- --all                   # every house you've saved
   ```
5. Approve in Telegram → live within minutes.

Requirements: `.env.local` must have `SUPABASE_SERVICE_ROLE_KEY` (to write the
pending rows) and `ANTHROPIC_API_KEY` (Haiku extraction, ~$0.025/page). Saved
HTML is git-ignored — never committed. The page-hash cache means re-saving an
unchanged page costs nothing; only changed pages spend a model call.

See `scripts/ingest/.local/README.md` for the same checklist next to the folder.

## 8. Reader email — what approval actually sends

Approving a batch does **not** email everyone. The daily crawl exists for
freshness; a reader who follows twenty houses must never get twenty emails a
day. So the send is split:

| When | What | Who |
|---|---|---|
| On approval (instant) | **Date changes only** (`change_kind='date-changed'`) | followers of that company / touched works |
| Thursday 07:00 JST (cron) | **The weekly digest** — this week on stage · worth the journey (12 weeks out, every house, never repeated to the same reader) · newly announced | every subscriber, including newsletter-only ones |

A reader with nothing in all three sections is skipped that week — an empty
letter costs more trust than a missed one. Both paths are idempotent
(`notification_log` keyed by `digest:<ISO-week>` or the batch id), so a retry
or a double-tap can't double-send. Cast is never listed; every entry links to
the company's own site and the source listing, under a standing "confirm with
the house before booking" note.

Setup: run `007_notifications.sql` + `008_digest.sql`, set `RESEND_API_KEY`
(and later `EMAIL_FROM` once the domain is verified) and `CRON_SECRET` in
Vercel. Test with `npx tsx scripts/test-digest.ts you@example.com` (dry run),
then `--send`; re-running must report `sent: 0`. The email argument is
normalized (trim + lowercase) before matching, so casing/whitespace can't
cause a false "0 subscribers" result.

### 9. Sign-in — seeing your own followed companies

`follows`/`subscribers` stay email-based (unchanged, still how the digest is
addressed) but can now optionally link to a Supabase Auth account via a
nullable `user_id` column (`009_auth_follows.sql`), so a signed-in visitor can
see everything they follow at `/my/companies` instead of only ever getting a
one-shot "we'll email you" confirmation. Sign-in is passwordless (magic link,
`supabase.auth.signInWithOtp`) — no password UI, matching FollowButton's
low-friction, editorial tone. Anonymous following via `/api/follow` is
completely unaffected; `user_id` is simply null for those rows.

Setup: run `009_auth_follows.sql`, then in the Supabase dashboard set
**Authentication → URL Configuration → Site URL / Redirect URLs** to include
the deployed domain + `/auth/callback`. No new environment variables are
required (reuses `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY`).
