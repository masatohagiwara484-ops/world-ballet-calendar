/**
 * Review queue CLI — approve/reject pending performances from the terminal.
 *
 * This is the Telegram-free equivalent of the approval webhook: it lets the
 * owner SEE every row the crawl wrote as `review_status='pending'` and then
 * publish or reject them, all from their own machine. The human-in-the-loop
 * trust gate is preserved — nothing is published until you run --publish after
 * eyeballing the list. Use this when the Telegram webhook isn't set up yet.
 *
 *   npm run review:pending                         # LIST all pending (no writes)
 *   npm run review:pending -- --slug metropolitan-opera   # LIST one company
 *   npm run review:pending -- --slug metropolitan-opera --publish   # publish it
 *   npm run review:pending -- --publish            # publish ALL pending
 *   npm run review:pending -- --slug X --reject    # reject (discard) one company
 *   npm run review:pending -- --fresh              # only rows the last 24h of crawling saw
 *   npm run review:pending -- --fresh --publish    # publish just those
 *   npm run review:pending -- --stale --reject     # clear rows no recent crawl confirmed
 *
 * --fresh / --stale split the queue by `last_seen_at` (every row a crawl finds
 * is stamped). A row that sat in the queue for months while its house changed
 * the page is "stale": publishing it would stamp an unconfirmed date as verified
 * today. Run the crawl, publish --fresh, reject --stale.
 *
 * Publishing mirrors the webhook exactly: confirmed cancellations become
 * `rejected` (hidden), everything else becomes `published` with a fresh
 * `last_verified` stamp. Published rows appear on the live site at the next ISR
 * revalidate (≤1h) or immediately after a redeploy.
 */
import { config } from 'dotenv'
import { getWriter } from './state'
import { partitionForPublish, describeHidden } from '../../src/lib/review-guard'
import { describeNightPublish, publishNightsFor, rejectNightsFor } from '../../src/lib/night-review'
import { withAwaitingNights, type PendingRow as SharedPendingRow } from '../../src/lib/pending-digest'

config({ path: '.env.local' })

type PendingRow = SharedPendingRow

function parseArgs(argv: string[]) {
  return {
    slug: argv.includes('--slug') ? argv[argv.indexOf('--slug') + 1] : null,
    publish: argv.includes('--publish'),
    reject: argv.includes('--reject'),
    fresh: argv.includes('--fresh'),
    stale: argv.includes('--stale'),
  }
}

async function main(): Promise<void> {
  const { slug, publish, reject, fresh, stale } = parseArgs(process.argv.slice(2))
  if (fresh && stale) {
    console.error('✗ --fresh and --stale are opposites; pass one.')
    process.exit(1)
  }
  // "Recent" = the last 24 hours: a full crawl takes well under an hour, and the
  // review normally follows the same day.
  const recent = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  // Publish exactly what this run listed: nights a crawl touches after this moment wait.
  const listedAt = new Date().toISOString()

  const client = getWriter()
  if (!client) {
    console.error(
      '✗ Supabase not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.'
    )
    process.exit(1)
  }

  let query = client
    .from('performances')
    .select(
      'id, company_slug, title, kind, start_date, end_date, venue, price_range, ticket_url, affiliate_url, confidence, change_kind, source_url'
    )
    .eq('review_status', 'pending')
    .order('company_slug')
    .order('start_date')
  if (slug) query = query.eq('company_slug', slug)
  if (fresh) query = query.gte('last_seen_at', recent)
  if (stale) query = query.or(`last_seen_at.is.null,last_seen_at.lt.${recent}`)

  const { data, error } = await query
  if (error) {
    console.error('✗ query failed:', error.message)
    process.exit(1)
  }
  // Runs already live whose NIGHTS await review (new nights, cast or time
  // changes, nights gone from the page) join the list as 🌙 rows.
  const rows = await withAwaitingNights(client, (data ?? []) as PendingRow[], slug ?? undefined)

  if (rows.length === 0) {
    const scope = [slug, fresh ? 'fresh' : stale ? 'stale' : ''].filter(Boolean).join(', ')
    console.log(`No pending rows${scope ? ` (${scope})` : ''}. Nothing to review.`)
    return
  }

  // Group by company for a readable digest.
  const byCompany = new Map<string, PendingRow[]>()
  for (const r of rows) {
    const list = byCompany.get(r.company_slug) ?? []
    list.push(r)
    byCompany.set(r.company_slug, list)
  }

  // "2026-09-12" → "12 Sep 2026" for a scannable, human date.
  const niceDate = (d: string | null): string => {
    if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return d ?? '—'
    const [y, m, day] = d.slice(0, 10).split('-')
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][parseInt(m, 10) - 1]
    return `${parseInt(day, 10)} ${mon ?? m} ${y}`
  }
  const niceSpan = (s: string, e: string | null): string =>
    !e || e === s ? niceDate(s) : `${niceDate(s)} → ${niceDate(e)}`
  const glyph = (k: string): string => (k === 'ballet' ? '🩰' : k === 'opera' ? '🎭' : '🎟')
  const changeTag = (k: string | null): string =>
    k === 'date-changed' ? '📅 date' : k === 'price-changed' ? '💷 price' : k === 'cancelled' ? '❌ cancel' : k === 'nights' ? '🌙 nights' : '➕ new'

  // Run-wide summary first — the at-a-glance the aim asks for.
  const totals = new Map<string, number>()
  for (const r of rows) totals.set(r.change_kind ?? 'new', (totals.get(r.change_kind ?? 'new') ?? 0) + 1)
  const summary = [...totals].map(([k, n]) => `${changeTag(k)} ${n}`).join('   ')
  const bar = '─'.repeat(72)
  console.log(`\n┌${bar}┐`)
  const scopeTag = fresh ? ' · seen in the last 24h' : stale ? ' · NOT seen in the last 24h' : ''
  console.log(`│ 📋 ${rows.length} pending row(s)${slug ? ` · ${slug}` : ''}${scopeTag} across ${byCompany.size} house(s)`)
  console.log(`│ ${summary}`)
  console.log(`└${bar}┘`)

  for (const [company, list] of byCompany) {
    console.log(`\n▌ ${glyph(list[0]?.kind ?? '')} ${company}  ·  ${list.length} performance(s)`)
    console.log(`  ${'┈'.repeat(70)}`)
    for (const r of list) {
      const flags = [
        r.change_kind && r.change_kind !== 'new' ? changeTag(r.change_kind) : '',
        r.confidence != null && r.confidence < 0.9 ? `⚠️ conf ${r.confidence.toFixed(2)}` : '',
        r.affiliate_url ? '💰 aff' : r.ticket_url ? '🎟 ticket' : '⚠️ no-link',
        r.price_range ? `· ${r.price_range}` : '',
      ]
        .filter(Boolean)
        .join('  ')
      const title = r.title.length > 48 ? `${r.title.slice(0, 47)}…` : r.title
      console.log(`   ${glyph(r.kind)} ${title.padEnd(49)} ${niceSpan(r.start_date, r.end_date)}`)
      if (flags) console.log(`      ${flags}`)
      if (r.night_note) console.log(`      🌙 ${r.night_note}`)
    }
  }
  console.log('')

  if (!publish && !reject) {
    const flags = [slug ? `--slug ${slug}` : '', fresh ? '--fresh' : stale ? '--stale' : ''].filter(Boolean).join(' ')
    const pre = flags ? `${flags} ` : ''
    console.log('Review the list above. To act:')
    console.log(`  npm run review:pending -- ${pre}--publish    # publish these`)
    console.log(`  npm run review:pending -- ${pre}--reject     # discard these`)
    console.log(`  npm run review:telegram${slug ? ` -- --slug ${slug}` : ''}             # review from Telegram instead`)
    return
  }

  const ids = rows.map((r) => r.id)

  if (reject) {
    const { error: e } = await client
      .from('performances')
      .update({ review_status: 'rejected' })
      .in('id', ids)
      .eq('review_status', 'pending')
    if (e) {
      console.error('✗ reject failed:', e.message)
      process.exit(1)
    }
    await rejectNightsFor(client, ids)
    console.log(`🚫 Rejected ${ids.length} row(s) and their pending nights.`)
    return
  }

  // publish — the guard decides what actually goes live. It lives in
  // src/lib/review-guard so the Telegram webhook applies the IDENTICAL rules:
  // cancellations, implausible dates and non-performance rows are hidden.
  // Only runs that are themselves pending are judged here; a 🌙 row is a LIVE
  // run whose nights alone await review — the run itself must never be hidden.
  const { publishIds, hideIds, hidden } = partitionForPublish(rows.filter((r) => r.change_kind !== 'nights'))

  for (const reason of ['implausible-date', 'non-performance', 'ended'] as const) {
    const group = hidden.filter((h) => h.reason === reason)
    if (!group.length) continue
    const label =
      reason === 'implausible-date'
        ? 'row(s) with implausible dates (kept off the live site)'
        : reason === 'ended'
          ? 'row(s) whose run has already ended'
          : 'non-performance row(s) (sales/tours/classes)'
    console.log(`⚠️  Auto-rejecting ${group.length} ${label}:`)
    for (const { row: r } of group.slice(0, 10)) {
      console.log(`      - ${r.company_slug}  "${r.title.slice(0, 40)}"  ${r.start_date}…${r.end_date}`)
    }
  }

  if (hideIds.length) {
    const { error: e } = await client
      .from('performances')
      .update({ review_status: 'rejected' })
      .in('id', hideIds)
    if (e) {
      console.error('✗ hiding cancellations/bad-date rows failed:', e.message)
      process.exit(1)
    }
  }

  const { error: e2 } = await client
    .from('performances')
    .update({ review_status: 'published', last_verified: new Date().toISOString() })
    .in('id', publishIds)
    .eq('review_status', 'pending')
  if (e2) {
    console.error('✗ publish failed:', e2.message)
    process.exit(1)
  }
  const withheld = describeHidden(hidden)
  console.log(`✅ Published ${publishIds.length} row(s)${withheld ? `, withheld ${withheld}` : ''}.`)
  // Nights of every run that is live now, through the shared night guard.
  const nightResult = await publishNightsFor(client, ids, { notAfter: listedAt })
  const nightLine = describeNightPublish(nightResult)
  if (nightLine) console.log(`🌙 Nights: ${nightLine}.`)
  console.log('   They appear on the live site at the next revalidate (≤1h) or after a redeploy.')
}

main().catch((err) => {
  console.error('review-pending crashed:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
