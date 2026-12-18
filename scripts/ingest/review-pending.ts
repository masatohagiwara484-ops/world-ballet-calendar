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
 *   npm run review:pending -- --tidy               # reject only the obvious junk (see below)
 *   npm run review:pending -- --fresh --except a,b --publish   # all houses but these
 *   npm run review:pending -- --ids id1,id2 --reject   # act on specific rows only
 *   npm run review:pending -- --publish --skip-cancelled   # publish, leave cancellations pending
 *   npm run review:pending -- --restore            # put back live rows a price change pulled off
 *
 * --fresh / --stale split the queue by `last_seen_at` (every row a crawl finds
 * is stamped). A row that sat in the queue for months while its house changed
 * the page is "stale": publishing it would stamp an unconfirmed date as verified
 * today. Run the crawl, publish --fresh, reject --stale.
 *
 * --tidy rejects ONLY rows that could never be published anyway — the same
 * guard --publish applies (ended runs, implausible dates, talks/classes/tours),
 * plus visiting-company rows, legacy ids from the old year bug (…-0026,
 * …-2002), and "cancelled" markers for runs that are already over. Everything
 * else stays pending for the owner. Safe to run before every review.
 *
 * Publishing mirrors the webhook exactly: confirmed cancellations become
 * `rejected` (hidden), everything else becomes `published` with a fresh
 * `last_verified` stamp. Published rows appear on the live site at the next ISR
 * revalidate (≤1h) or immediately after a redeploy.
 */
import { config } from 'dotenv'
import { getWriter } from './state'
import { stampCheckedAtCrawl } from '../../src/lib/checked-stamp'
import { partitionForPublish, describeHidden } from '../../src/lib/review-guard'
import { findDuplicates, isAwayVenue, isExcludedForCompany } from '../../src/lib/ingest-filters'
import { describeNightPublish, publishNightsFor, rejectNightsFor } from '../../src/lib/night-review'
import { withAwaitingNights, type PendingRow as SharedPendingRow } from '../../src/lib/pending-digest'

config({ path: '.env.local' })

type PendingRow = SharedPendingRow

function parseArgs(argv: string[]) {
  return {
    slug: argv.includes('--slug') ? argv[argv.indexOf('--slug') + 1] : null,
    except: argv.includes('--except') ? (argv[argv.indexOf('--except') + 1] ?? '').split(',').filter(Boolean) : [],
    publish: argv.includes('--publish'),
    reject: argv.includes('--reject'),
    fresh: argv.includes('--fresh'),
    stale: argv.includes('--stale'),
    tidy: argv.includes('--tidy'),
    ids: argv.includes('--ids') ? (argv[argv.indexOf('--ids') + 1] ?? '').split(',').filter(Boolean) : [],
    skipCancelled: argv.includes('--skip-cancelled'),
    restore: argv.includes('--restore'),
  }
}

async function main(): Promise<void> {
  const { slug, except, publish, reject, fresh, stale, tidy, restore, ids: onlyIds, skipCancelled } = parseArgs(process.argv.slice(2))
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
  // Hold back houses whose rows still need checking, act on everything else.
  if (except.length) query = query.not('company_slug', 'in', `(${except.join(',')})`)
  if (onlyIds.length) query = query.in('id', onlyIds)
  // A "cancelled" row is only an absence from the listing; until the house
  // confirms it, leave it pending rather than let publish hide a live show.
  if (skipCancelled) query = query.or('change_kind.is.null,change_kind.neq.cancelled')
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

  if (tidy) {
    await tidyQueue(client, rows)
    return
  }
  if (restore) {
    await restorePriceOnly(client, rows)
    return
  }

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

  const { data: moved, error: e2 } = await client
    .from('performances')
    .update({ review_status: 'published', last_verified: new Date().toISOString() })
    .in('id', publishIds)
    .eq('review_status', 'pending')
    .select('id')
  if (e2) {
    console.error('✗ publish failed:', e2.message)
    process.exit(1)
  }
  // Approval is a check too: stamp "checked against the official site" at the
  // time the crawl read the page — only on the rows this approval moved.
  await stampCheckedAtCrawl(client, ((moved ?? []) as { id: string }[]).map((r) => r.id), listedAt)
  const withheld = describeHidden(hidden)
  console.log(`✅ Published ${publishIds.length} row(s)${withheld ? `, withheld ${withheld}` : ''}.`)
  // Nights of every run that is live now, through the shared night guard.
  const nightResult = await publishNightsFor(client, ids, { notAfter: listedAt })
  const nightLine = describeNightPublish(nightResult)
  if (nightLine) console.log(`🌙 Nights: ${nightLine}.`)
  console.log('   They appear on the live site at the next revalidate (≤1h) or after a redeploy.')
}

/**
 * Before 2026-12-04 a price-only change re-queued a PUBLISHED row, taking a live
 * show off the site until someone approved it again. The crawl now refreshes
 * prices in place; this puts back the rows the old behaviour pulled. Only rows
 * that were published before (last_verified set) and whose ONLY change is the
 * price — the dates are the ones the owner already approved. Still guarded.
 */
async function restorePriceOnly(
  client: NonNullable<ReturnType<typeof getWriter>>,
  rows: PendingRow[]
): Promise<void> {
  const candidates = rows.filter((r) => r.change_kind === 'price-changed')
  if (!candidates.length) {
    console.log('Nothing to restore.')
    return
  }
  const { data, error } = await client
    .from('performances')
    .select('id, last_verified')
    .in('id', candidates.map((r) => r.id))
  if (error) {
    console.error('✗ query failed:', error.message)
    process.exit(1)
  }
  const wasLive = new Set(((data ?? []) as { id: string; last_verified: string | null }[]).filter((r) => r.last_verified).map((r) => r.id))
  const { publishIds } = partitionForPublish(candidates.filter((r) => wasLive.has(r.id)))
  if (!publishIds.length) {
    console.log('Nothing to restore.')
    return
  }
  const { data: restored, error: e } = await client
    .from('performances')
    .update({ review_status: 'published', change_kind: null })
    .in('id', publishIds)
    .eq('review_status', 'pending')
    .select('id')
  if (e) {
    console.error('✗ restore failed:', e.message)
    process.exit(1)
  }
  await stampCheckedAtCrawl(client, ((restored ?? []) as { id: string }[]).map((r) => r.id), new Date().toISOString())
  console.log(`♻️  Restored ${publishIds.length} previously-live row(s) whose only change was the price.`)
}

/** Year a legacy id ends with (`p-…-2027`, `p-…-2027-2`), or null. */
function idYear(id: string): number | null {
  const m = /-(\d{4})(?:-\d{1,2})?$/.exec(id)
  return m ? parseInt(m[1], 10) : null
}

/**
 * Reject the rows that can never be published — nothing a human needs to look
 * at. Prints one line per reason so the owner can see what was cleared.
 */
async function tidyQueue(client: NonNullable<ReturnType<typeof getWriter>>, rows: PendingRow[]): Promise<void> {
  const today = new Date().toISOString().slice(0, 10)
  const reasons = new Map<string, PendingRow[]>()
  const add = (why: string, r: PendingRow) => reasons.set(why, [...(reasons.get(why) ?? []), r])

  const { hidden } = partitionForPublish(rows)
  const taken = new Set<string>()
  for (const h of hidden) {
    const r = h.row as PendingRow
    if (h.reason === 'cancelled') {
      // A cancellation of a run that has ALREADY ended is not news — clear it.
      // A cancellation of a live run is real and stays for the owner.
      if ((r.end_date ?? r.start_date) < today) add('cancel marker for an ended run', r)
      else continue
    } else {
      add(h.reason, r)
    }
    taken.add(r.id)
  }
  for (const r of rows) {
    if (taken.has(r.id)) continue
    const y = idYear(r.id)
    if (y != null && (y < 2025 || y > 2035)) add('legacy id (old year bug)', r)
    else if (isExcludedForCompany(r.company_slug, r.title)) add('visiting company / not a show', r)
    else if (isAwayVenue(r.company_slug, r.venue)) add('tour stop in another city', r)
    else continue
    taken.add(r.id)
  }

  // Duplicate runs of the same work — compared with the published rows too, so
  // a pending copy of a live run is caught.
  const { data: live } = await client
    .from('performances')
    .select('id, company_slug, title, start_date, end_date')
    .eq('review_status', 'published')
  const bySlug = new Map<string, PendingRow[]>()
  for (const r of rows) if (!taken.has(r.id)) bySlug.set(r.company_slug, [...(bySlug.get(r.company_slug) ?? []), r])
  for (const [slugKey, list] of bySlug) {
    const others = ((live ?? []) as PendingRow[]).filter((l) => l.company_slug === slugKey)
    for (const id of findDuplicates(list, others)) {
      const r = list.find((x) => x.id === id)
      if (r) add('duplicate of another run of the same work', r)
    }
  }

  const ids = [...reasons.values()].flat().map((r) => r.id)
  if (!ids.length) {
    console.log(`🧹 Nothing to tidy — all ${rows.length} pending row(s) need a human look.`)
    return
  }
  for (const [why, list] of reasons) {
    console.log(`🧹 ${list.length} × ${why}`)
    for (const r of list.slice(0, 8)) {
      console.log(`      - ${r.company_slug}  "${r.title.slice(0, 40)}"  ${r.start_date}…${r.end_date ?? ''}`)
    }
    if (list.length > 8) console.log(`      … and ${list.length - 8} more`)
  }
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await client
      .from('performances')
      .update({ review_status: 'rejected' })
      .in('id', ids.slice(i, i + 200))
      .eq('review_status', 'pending')
    if (error) {
      console.error('✗ tidy failed:', error.message)
      process.exit(1)
    }
  }
  await rejectNightsFor(client, ids) // staged nights of a hidden run go with it
  console.log(`✅ Tidied ${ids.length} row(s); ${rows.length - ids.length} remain pending for review.`)
}

main().catch((err) => {
  console.error('review-pending crashed:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
