/**
 * Model comparison over SAVED extraction inputs — no crawl, no Supabase, no writes.
 *
 * A crawl with INGEST_DEBUG=1 saves the exact text each house's page gave the
 * model to scripts/ingest/.debug/<source>-llm-input.txt. This script re-runs
 * those inputs through two or more models and prints, per house, how many
 * productions each found and which titles only one of them found — the evidence
 * for choosing INGEST_MODEL, gathered on the owner's Mac without uploading pages.
 *
 *   npm run ingest:compare                                   # haiku-4-5 vs opus-5-5, every saved input
 *   npm run ingest:compare -- --only boston-ballet,royal-opera
 *   npm run ingest:compare -- --models claude-sonnet-5-5,claude-opus-5-5
 *
 * Costs API tokens (every input × every model). Nothing is written anywhere.
 */
import { config } from 'dotenv'
import { readdir, readFile } from 'node:fs/promises'
import { extractFromText } from './extract-llm'
import { normalizeMany } from '../scrapers/normalize'
import { isExcludedForCompany } from './filters'
import { companies } from '../../src/data/companies'

config({ path: '.env.local' })

function arg(name: string): string | null {
  const i = process.argv.indexOf(name)
  return i >= 0 ? (process.argv[i + 1] ?? null) : null
}

interface Found {
  /** production id → "Title  start→end" (merged span over that id's rows) */
  runs: Map<string, string>
  seconds: number
}

async function runModel(text: string, slug: string, model: string): Promise<Found> {
  const t0 = Date.now()
  const companyName = companies.find((c) => c.slug === slug)?.name
  const raws = await extractFromText(text, slug, undefined, { companyName, model })
  const { valid } = normalizeMany(raws, new Map(companies.map((c) => [c.slug, c.id])))
  const spans = new Map<string, { title: string; start: string; end: string }>()
  for (const v of valid) {
    if (isExcludedForCompany(slug, v.title)) continue
    const cur = spans.get(v.id)
    if (!cur) spans.set(v.id, { title: v.title, start: v.start_date, end: v.end_date })
    else {
      if (v.start_date < cur.start) cur.start = v.start_date
      if (v.end_date > cur.end) cur.end = v.end_date
    }
  }
  const runs = new Map([...spans].map(([id, s]) => [id, `${s.title}  ${s.start}→${s.end}`]))
  return { runs, seconds: (Date.now() - t0) / 1000 }
}

async function main(): Promise<void> {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('✗ ANTHROPIC_API_KEY is not set (.env.local).')
    process.exit(1)
  }
  const models = (arg('--models') ?? 'claude-haiku-4-5,claude-opus-5-5').split(',').map((m) => m.trim())
  const only = arg('--only')?.split(',').map((s) => s.trim())

  const dir = new URL('./.debug/', import.meta.url)
  let files: string[]
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith('-llm-input.txt'))
  } catch {
    console.error('✗ No saved inputs. Run a crawl with INGEST_DEBUG=1 first.')
    process.exit(1)
  }
  if (only) files = files.filter((f) => only.some((o) => f.startsWith(o)))
  if (!files.length) {
    console.error('✗ No matching *-llm-input.txt files in scripts/ingest/.debug/.')
    process.exit(1)
  }

  const totals = new Map(models.map((m) => [m, 0]))
  for (const f of files.sort()) {
    const source = f.replace(/-llm-input\.txt$/, '')
    const slug = source.split('--')[0]
    const text = await readFile(new URL(f, dir), 'utf8')
    console.log(`\n=== ${source} (${text.length} chars) ===`)
    const results = new Map<string, Found>()
    for (const m of models) {
      try {
        const r = await runModel(text, slug, m)
        results.set(m, r)
        totals.set(m, (totals.get(m) ?? 0) + r.runs.size)
        console.log(`  ${m.padEnd(22)} ${String(r.runs.size).padStart(3)} productions  (${r.seconds.toFixed(0)}s)`)
      } catch (err) {
        console.log(`  ${m.padEnd(22)} ✗ ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    // Titles only one model found — the rows to check against the house's site.
    for (const m of models) {
      const mine = results.get(m)
      if (!mine) continue
      const others = models.filter((o) => o !== m).map((o) => results.get(o)).filter(Boolean) as Found[]
      const unique = [...mine.runs].filter(([id]) => others.every((o) => !o.runs.has(id)))
      for (const [, line] of unique.slice(0, 12)) console.log(`    only ${m}: ${line}`)
      if (unique.length > 12) console.log(`    … ${unique.length - 12} more only in ${m}`)
    }
  }
  console.log('\n=== totals ===')
  for (const [m, n] of totals) console.log(`  ${m.padEnd(22)} ${n} productions across ${files.length} input(s)`)
  console.log('\nCheck the "only …" rows against each house\'s site, then set INGEST_MODEL in .env.local.')
}

main().catch((err) => {
  console.error('compare crashed:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
