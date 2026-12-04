/**
 * Launch gate for performance nights (docs/features/performance-nights-spec.md):
 * for every house, how many upcoming published runs have their nights, times
 * and cast on the site — and what still awaits review.
 *
 *   npm run audit:nights                 # every house
 *   npm run audit:nights -- --slug royal-ballet
 *
 * Read-only. Needs SUPABASE_SERVICE_ROLE_KEY (owner's Mac / .env.local).
 */
import { config } from 'dotenv'
import { getWriter } from './state'
import { runsWithAwaitingNights } from '../../src/lib/night-review'

config({ path: '.env.local' })

interface Run { id: string; company_slug: string; end_date: string }
interface Night { performance_id: string; start_time: string | null; cast_members: unknown[] | null; status: string }

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const slug = argv.includes('--slug') ? argv[argv.indexOf('--slug') + 1] : undefined
  const client = getWriter()
  if (!client) {
    console.error('✗ Supabase not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.')
    process.exit(1)
  }
  const today = new Date().toISOString().slice(0, 10)
  let q = client.from('performances').select('id, company_slug, end_date').eq('review_status', 'published').gte('end_date', today)
  if (slug) q = q.eq('company_slug', slug)
  const { data: runData, error } = await q
  if (error) throw new Error(error.message)
  const runs = (runData ?? []) as Run[]

  const nights: Night[] = []
  for (let i = 0; i < runs.length; i += 100) {
    const { data, error: e } = await client
      .from('performance_nights')
      .select('performance_id, start_time, cast_members, status')
      .in('performance_id', runs.slice(i, i + 100).map((r) => r.id))
      .eq('review_status', 'published')
    if (e) {
      console.error(`✗ performance_nights unreadable (${e.message}) — apply migrations 010 + 012.`)
      process.exit(1)
    }
    nights.push(...((data ?? []) as Night[]))
  }
  const awaiting = await runsWithAwaitingNights(client, slug)

  const byRun = new Map<string, Night[]>()
  for (const n of nights) byRun.set(n.performance_id, [...(byRun.get(n.performance_id) ?? []), n])
  const byHouse = new Map<string, Run[]>()
  for (const r of runs) byHouse.set(r.company_slug, [...(byHouse.get(r.company_slug) ?? []), r])

  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—').padStart(5)
  console.log(`\nPerformance nights — coverage of upcoming published runs (${today})\n`)
  console.log(`${'house'.padEnd(30)} ${'runs'.padStart(5)} ${'nights'.padStart(7)} ${'times'.padStart(6)} ${'cast'.padStart(6)} ${'review'.padStart(7)}`)
  let tRuns = 0, tN = 0, tT = 0, tC = 0, tA = 0
  for (const [house, list] of [...byHouse].sort((a, b) => a[0].localeCompare(b[0]))) {
    const withN = list.filter((r) => byRun.get(r.id)?.length)
    const withT = withN.filter((r) => byRun.get(r.id)!.some((n) => n.start_time))
    const withC = withN.filter((r) => byRun.get(r.id)!.some((n) => (n.cast_members ?? []).length))
    const aw = list.filter((r) => awaiting.has(r.id)).length
    tRuns += list.length; tN += withN.length; tT += withT.length; tC += withC.length; tA += aw
    console.log(`${house.padEnd(30)} ${String(list.length).padStart(5)} ${pct(withN.length, list.length)}  ${pct(withT.length, list.length)} ${pct(withC.length, list.length)} ${String(aw || '').padStart(7)}`)
  }
  console.log(`${'─'.repeat(66)}\n${'ALL'.padEnd(30)} ${String(tRuns).padStart(5)} ${pct(tN, tRuns)}  ${pct(tT, tRuns)} ${pct(tC, tRuns)} ${String(tA || '').padStart(7)}`)
  console.log(`\nnights = runs whose nights are live · times = with a curtain time · cast = with any announced cast`)
  console.log(`review = runs with nights awaiting approval (npm run review:pending)`)
  console.log(`Launch gate: every upcoming run of the top 10 houses has its nights; the rest read "Nights to be confirmed".`)
}

main().catch((err) => {
  console.error('audit-nights crashed:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
