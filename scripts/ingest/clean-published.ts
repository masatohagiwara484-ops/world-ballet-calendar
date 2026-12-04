/**
 * Hides visible rows (published or pending) that should not be on the site.
 * A row is hidden when it is:
 *   • ended — the last night is before today (kept in the DB for provenance),
 *   • not a performance — talks, tours of the building, studio events, tour stops
 *     in other cities named in the title (isExcludedForCompany),
 *   • a tour stop by venue — the company lists it, but in another city (isAwayVenue),
 *   • misfiled — an opera listed under the ballet company of the same house
 *     (findMisfiled; e.g. Paris operas under paris-opera-ballet),
 *   • a duplicate — the same work over a range inside another row's (findDuplicates),
 *   • named explicitly with --ids (owner's call after checking the house's site).
 *
 * Hidden rows get review_status='rejected': they leave the live site but stay
 * in the DB. run-ingest applies the same filters on the way in.
 *
 *   npm run clean:published                       # DRY RUN — lists what would be hidden
 *   npm run clean:published -- --yes              # actually hide them
 *   npm run clean:published -- --ids a,b --yes    # also hide these specific rows
 */
import { config } from 'dotenv'
import { getWriter } from './state'
import { rejectNightsFor } from '../../src/lib/night-review'
import { isExcludedForCompany } from './filters'
import { findDuplicates, findMisfiled, isAwayVenue } from '../../src/lib/ingest-filters'

config({ path: '.env.local' })

interface Row {
  id: string
  company_slug: string
  title: string
  review_status: string
  start_date: string
  end_date: string | null
  venue: string | null
}

async function main(): Promise<void> {
  const client = getWriter()
  if (!client) {
    console.error('✗ Supabase not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.')
    process.exit(1)
  }
  const argv = process.argv.slice(2)
  const apply = argv.includes('--yes')
  const named = new Set(argv.includes('--ids') ? (argv[argv.indexOf('--ids') + 1] ?? '').split(',').filter(Boolean) : [])

  // Only consider rows that are (or could become) visible.
  const { data, error } = await client
    .from('performances')
    .select('id, company_slug, title, review_status, start_date, end_date, venue')
    .in('review_status', ['published', 'pending'])
  if (error) {
    console.error('✗ query failed:', error.message)
    process.exit(1)
  }
  const rows = (data ?? []) as Row[]
  const today = new Date().toISOString().slice(0, 10)
  const live = rows.filter((r) => (r.end_date ?? r.start_date) >= today)
  const misfiled = new Set(findMisfiled(live))
  const dupes = new Set<string>()
  for (const slug of new Set(live.map((r) => r.company_slug))) {
    const mine = live.filter((r) => r.company_slug === slug && !misfiled.has(r.id))
    // Pending rows are compared against published ones but a published row is
    // only dropped by another published row — the owner approved it.
    const pub = mine.filter((r) => r.review_status === 'published')
    for (const id of findDuplicates(pub)) dupes.add(id)
    for (const id of findDuplicates(mine.filter((r) => r.review_status === 'pending'), pub)) dupes.add(id)
  }

  const why = (r: Row): string | null => {
    if (named.has(r.id)) return 'named with --ids'
    if ((r.end_date ?? r.start_date) < today) return `ended ${r.end_date ?? r.start_date}`
    if (isExcludedForCompany(r.company_slug, r.title)) return 'not a performance'
    if (isAwayVenue(r.company_slug, r.venue)) return `tour stop at ${r.venue}`
    if (misfiled.has(r.id)) return 'opera filed under the ballet company'
    if (dupes.has(r.id)) return 'duplicate of another run'
    return null
  }
  const toReject = rows.filter((r) => why(r) !== null)
  const missing = [...named].filter((id) => !rows.some((r) => r.id === id))
  if (missing.length) console.log(`⚠️  not found or already hidden: ${missing.join(', ')}`)

  if (toReject.length === 0) {
    console.log('Nothing to clean — no ended, non-performance, tour-stop, misfiled or duplicate rows are visible.')
    return
  }

  console.log(`\n=== ${toReject.length} row(s) to hide ===\n`)
  const byCompany = new Map<string, Row[]>()
  for (const r of toReject) {
    const list = byCompany.get(r.company_slug) ?? []
    list.push(r)
    byCompany.set(r.company_slug, list)
  }
  for (const [company, list] of byCompany) {
    console.log(`▌ ${company} — ${list.length}`)
    for (const r of list) {
      console.log(`    [${r.review_status}] ${r.title.slice(0, 60)}  ${r.start_date}…${r.end_date ?? ''}  — ${why(r)}`)
    }
    console.log('')
  }

  if (!apply) {
    console.log('DRY RUN — nothing changed. Re-run with  npm run clean:published -- --yes  to hide them.')
    return
  }

  const ids = toReject.map((r) => r.id)
  for (let i = 0; i < ids.length; i += 200) {
    const { error: e } = await client
      .from('performances')
      .update({ review_status: 'rejected' })
      .in('id', ids.slice(i, i + 200))
    if (e) {
      console.error('✗ reject failed:', e.message)
      process.exit(1)
    }
  }
  await rejectNightsFor(client, ids) // staged (pending) nights of a hidden run go with it
  console.log(`🚫 Hid ${ids.length} row(s). They no longer appear on the live site.`)
  console.log('   Redeploy or wait for the next revalidate (≤1h) to see the change.')
}

main().catch((err) => {
  console.error('clean-published crashed:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
