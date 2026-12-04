---
name: season-refresh
description: The owner-light data refresh loop for première. Use when asked to "refresh the data", "update performances", "run the weekly refresh", or when published dates are stale. Runs ON THE OWNER'S MAC (residential IP + real Chrome) — crawl every house, repair broken sources by reading the official site in Chrome, verify each change against its source, then publish only after the owner says yes.
---

# Season refresh — crawl → repair → verify → one approval

## Why this exists
Three things made real data painful: cloud machines get 403 from the houses,
listing URLs rot (Paris was a 404, Vienna an empty shell), and the owner had to
find URLs by hand and review rows in a terminal. An agent session on the owner's
Mac removes all three: it has the residential IP, it can read the official site
in the owner's Chrome to find the right page itself, and it does the first-pass
verification so the owner only answers one question.

**Where this runs:** a Claude session on the owner's Mac, in this repo, with
`.env.local` present. In a cloud container it cannot work — house sites and
Supabase are unreachable there. If you are in the cloud and no computer is
attached, say so and stop; never substitute mocked or remembered data.

## The rules that do not bend
1. **Nothing publishes without the owner's explicit yes in this conversation.**
   Publishing goes through `npm run review:pending -- --publish`, which applies
   the shared guard (`src/lib/review-guard.ts`). Never write `published` any
   other way. A yes for one batch is not a yes for the next.
2. **No fabricated data.** A date you could not confirm on the house's own page
   stays pending or is rejected. Empty beats wrong.
3. **Read like a visitor.** Open public pages only. Never solve a CAPTCHA, log
   in, or defeat an active challenge — a house that challenges is skipped and
   reported, not bypassed (`docs/SOURCES.md` tiers).
4. Secrets stay in `.env.local`; never print them.

## Protocol

### 1. Baseline
```bash
git pull --ff-only
npm ci            # only if node_modules is missing or the lockfile changed
npm run audit:published -- --suspicious   # what is already live and doubtful
npm run review:pending -- --tidy          # auto-reject junk that could never publish
npm run review:pending                    # what is already waiting
```
Note the counts — the report at the end is a before/after. `--tidy` only
rejects rows the publish guard would withhold anyway (ended runs, implausible
dates, talks/classes/tours, visiting companies, legacy `…-0026` ids, cancel
markers of ended runs); everything else stays for the owner.

### 2. Crawl everything
```bash
INGEST_DEBUG=1 INGEST_TELEGRAM=off npm run ingest -- --all --live
# first run after the per-night ingestion shipped (Phase 1): add --force once,
# so unchanged pages are re-read and their nights get staged
```
Each source is isolated; one failure never stops the run. The run ends with a
**house health** table (also saved to `scripts/ingest/.reports/health-latest.json`):
**OK** (≥4 upcoming productions over ≥3 months) · **THIN** (something, but
less — usually partial pagination) · **FAIL** (nothing usable) · **CACHED**
(page unchanged, no spend). Only THIN and FAIL go to step 3 — never spend
time or tokens on an OK house.

Extraction uses `INGEST_MODEL` (default `claude-opus-5-5`, effort `INGEST_EFFORT`
= medium). Every LLM row must be grounded in the page text (rows whose title and
evidence aren't on the page are dropped and logged), and the model is told the
company name and its existing titles, so guests are excluded and titles stay
stable. `INGEST_TELEGRAM=off` keeps the run quiet when Telegram isn't in use.

After the crawl, `npm run audit:nights` shows per house how many upcoming runs
now carry nights / times / cast — include it in the before/after report.

### 3. Repair the ones that failed — this is the step a script cannot do
For each *empty / blocked / error* house, open its official site in Chrome and
find out why:
- **The listing moved** (new season path, redesigned site): find the page that
  lists the season, update its entry in `scripts/ingest/run-ingest.ts`, re-run
  `npm run ingest -- --source <slug> --live`.
- **The page only renders in a real browser** (plain fetch blocked, Chrome
  fine): save the rendered listing HTML to `scripts/ingest/.local/<slug>.html`
  and run `npm run ingest:local -- --source <slug>`.
- **No combined listing exists** (per-production pages): add the production URLs
  as `extraUrls` on the source.
- **One month per page** (THIN with only the current month — Munich, Vienna in
  the 2026-12-03 crawl): find the house's real month URL in Chrome and set
  `monthUrl` with `{YYYY}`/`{MM}` placeholders (and `months`, default 10).
- **The model missed rows that are on the page** (THIN, but the debug dump in
  `scripts/ingest/.debug/<source>-llm-input.txt` contains them): compare models
  on the saved text with `npm run ingest:compare -- --only <source>` before
  touching the prompt.
- **Active challenge / login wall:** leave it. Report it as blocked.

Then re-crawl only what you touched:
```bash
npm run ingest -- --retry --live --force   # just last run's THIN/FAIL houses
```
Commit source-config fixes on a branch; they are code changes like any other.

Known open repairs (2026-12-03): Met (JSON-LD gone — needs a new source),
Bayerische Staatsoper + Wiener Staatsoper/Staatsballett (month URLs), Royal
Opera (5 of ~70 links read), Boston Ballet (1 of ~6 productions), Royal Swedish
Ballet (3), Ballett Zürich (single dates, 1 link), Hungarian State Opera
(repertoire page has no dates), Joffrey (bot wall — `--local`), Bolshoi /
Mariinsky (no source).

### 4. Verify before asking — the first-pass review
Review only what THIS crawl confirmed: `npm run review:pending -- --fresh`.
Rows the crawl did not see in the last 24h (`--stale`) are leftovers from
older runs — never publish them; they are cleared in step 6.

`npm run review:pending -- --fresh` lists what the crawl wrote. For each house with pending
rows, open the row's `source_url` (or the house listing) in Chrome and check:
- title and run dates match the official page (watch the year on runs that
  cross New Year, and two engagements merged into one long run);
- it is a performance — not a class, talk, tour, workshop or broadcast;
- a **date change** on an already-published row really changed on the site;
- a **cancellation** is stated by the house, not inferred from a missing row.

Reject what is wrong (`-- --slug <slug> --reject` when a whole house is bad;
otherwise fix the cause and re-crawl that house). Keep a short list of anything
you could not confirm either way.

Also clear what is already live and wrong:
```bash
npm run clean:published            # dry run: non-performances that slipped through
npm run audit:published -- --suspicious
```

### 5. One question to the owner
Send a single summary, not a queue:
- per house: new · date-changed · cancelled · rejected-by-you (with the reason);
- the **few rows that need a human eye**, each with its official link;
- houses still blocked, and why.

Then ask once: publish these? Wait for the answer.

### 6. Publish (only after the yes)
```bash
npm run review:pending -- --fresh --publish  # or add --slug <slug>
npm run review:pending -- --stale --reject   # clear leftovers no crawl confirmed
npm run clean:published -- --yes             # only if the owner approved the hides
```
The guard also withholds runs that have already ended, so a months-old queue
can never stamp a finished show as "verified today".
Read the receipt — the guard names anything it withheld. Then confirm on the
live site (`/calendar`, one house page, `/this-week`): the rows are there and
the VerifiedDates badge shows today's date.

### 7. Close out
- Push the branch with any source-config fixes and tell the owner what changed.
- Report before/after: houses with data, upcoming performances, rows still
  pending, houses blocked.
- Add an entry to the current `reports/day-XX-report.md` (bilingual) only when
  the refresh changed code or uncovered something worth recording.

## Cadence
Weekly is enough — seasons do not move daily. Run it more often only around
season announcements (spring) and when an on-sale date is near.
