/**
 * npm run social:week — this week's Instagram post (F1), ready to post.
 *
 *   npm run social:week                         # the coming Monday's week
 *   npm run social:week -- --week 2026-12-07    # any date inside the week wanted
 *   npm run social:week -- --pick id1,id2,id3   # choose the slides yourself (ids in post.md)
 *   npm run social:week -- --max 4              # fewer slides (default 5)
 *   npm run social:week -- --snapshot rows.json # offline: published rows exported from Supabase
 *
 * Writes social-posts/week-YYYY-MM-DD/:
 *   01-cover.png … NN-close.png   1080×1350, upload in this order
 *   caption.txt                   paste as the caption (EN)
 *   caption-ja.txt                optional Japanese version
 *   alt-text.txt                  one line per image (Advanced settings → alt text)
 *   post.md                       the posting checklist, every slide's copy, other candidates
 *   pack.json                     the same, machine-readable
 *
 * Data: ONLY published rows — getPerformances() (review_status='published'),
 * or a snapshot where every row says review_status 'published'. Runs on the
 * owner's Mac (.env.local); cloud containers cannot reach Supabase.
 */
import { config } from 'dotenv'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { format, parseISO } from 'date-fns'
import type { PerformanceWithCompany } from '../src/lib/types'
import { companies } from '../src/data/companies'
import { buildWeekPack, upcomingPostWeek, weekContaining, type WeekPack } from '../src/lib/social/week-pack'
import { renderWeekCarousel } from '../src/lib/social/instagram-cards'

config({ path: '.env.local' })

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)

async function loadRuns(start: string, end: string): Promise<PerformanceWithCompany[]> {
  const snap = arg('snapshot')
  if (snap) {
    const rows = JSON.parse(await readFile(snap, 'utf8')) as Array<PerformanceWithCompany & { review_status?: string }>
    const bad = rows.filter((r) => r.review_status !== 'published')
    if (bad.length) {
      throw new Error(`snapshot has ${bad.length} row(s) without review_status 'published' — refusing (approval gate).`)
    }
    return rows
  }
  const { isSupabaseConfigured } = await import('../src/lib/supabase')
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured (.env.local). Run this on the Mac, or pass --snapshot.')
  }
  const { getPerformances, supabaseAnswered } = await import('../src/lib/data')
  const rows = await getPerformances({ start_date: start, end_date: end })
  // The data layer falls back to the bundled floor on any error — never post from that.
  if (!supabaseAnswered()) throw new Error('Supabase did not answer (timeout or error) — not building a post from the static floor.')
  return rows
}

/** DB rows may not carry the house handle; the curated list does. */
function withHandles(rows: PerformanceWithCompany[]): PerformanceWithCompany[] {
  const bySlug = new Map(companies.map((c) => [c.slug, c]))
  return rows.map((r) => ({
    ...r,
    company: { ...r.company, instagram: r.company.instagram ?? bySlug.get(r.company.slug)?.instagram },
  }))
}

function postMd(pack: WeekPack, files: string[]): string {
  const w = pack.week
  const lines = [
    `# Instagram — This week on stage · ${w.label}`,
    '',
    `Generated ${format(new Date(), 'd MMM yyyy HH:mm')} from published data only. Post on **Monday ${format(parseISO(w.start), 'd MMMM')}**.`,
    '',
    '## Post it (about two minutes)',
    '',
    `1. New post → select the ${files.length} images **in file order** (${files[0]} … ${files[files.length - 1]}).`,
    '2. Crop: choose **4:5** (original) — the images are 1080×1350.',
    '3. Caption: paste `caption.txt`.',
    '4. Advanced settings → Accessibility → paste each line of `alt-text.txt` into its image.',
    pack.location ? `5. Add location: **${pack.location}**.` : '5. Location: optional.',
    pack.handles.length
      ? `6. Tag people (on the house's slide): ${pack.handles.map((h) => `@${h}`).join(', ')}.`
      : '6. Tag people: none.',
    '7. Bio link points to `https://www.premierestages.com/this-week?utm_source=instagram&utm_medium=bio`.',
    '',
    '## Slides',
    '',
    ...pack.slides.map(
      (s, i) =>
        `${i + 2}. **${s.title}** — ${s.house}, ${s.city} · ${s.milestoneLabel} · ${s.runLabel} · ${
          s.nights ? s.nights.map((n) => `${n.label}${n.time ? ` ${n.time}` : ''}`).join(', ') : 'Nights to be confirmed'
        }${s.verifiedOn ? ` · verified ${s.verifiedOn}` : ' · **not verified — check before posting**'}  \n   id: \`${s.id}\``
    ),
    '',
    '## Caption',
    '',
    '```',
    pack.caption,
    '```',
    '',
    '## キャプション（日本語・任意）',
    '',
    '```',
    pack.captionJa,
    '```',
    '',
    '## Other runs this week (swap in with `--pick id1,id2,…`)',
    '',
    ...pack.candidates
      .filter((c) => !pack.slides.some((s) => s.id === c.id))
      .map((c) => `- ${c.title} — ${c.house}, ${c.city} · ${c.milestoneShort} · \`${c.id}\``),
    '',
    '## Left out automatically',
    '',
    ...(pack.skipped.length ? pack.skipped.map((s) => `- ${s.title} — ${s.house}: ${s.reason}`) : ['- none']),
    '',
  ]
  return lines.join('\n')
}

async function main() {
  const wk = arg('week')
  const week = wk ? weekContaining(wk) : upcomingPostWeek(format(new Date(), 'yyyy-MM-dd'))
  const pick = arg('pick')?.split(',').map((s) => s.trim()).filter(Boolean)
  const maxN = Number(arg('max'))
  const max = Number.isFinite(maxN) && maxN > 0 ? Math.floor(maxN) : undefined

  const rows = withHandles(await loadRuns(week.start, week.end))
  const pack = buildWeekPack(rows, week, { max, pick })

  if (pack.slides.length === 0) {
    console.log(`No published runs for ${week.label} — no F1 post this week (an empty week beats a wrong date).`)
    process.exitCode = 2
    return
  }
  if (pick && pack.slides.length !== pick.length) {
    console.warn(`⚠ ${pick.length - pack.slides.length} --pick id(s) not found among this week's eligible runs.`)
  }

  const dir = arg('out') ?? join('social-posts', `week-${week.start}`)
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })

  const pngs = await renderWeekCarousel(pack)
  const names = [
    '01-cover.png',
    ...pack.slides.map((s, i) => `${String(i + 2).padStart(2, '0')}-${slug(s.title)}.png`),
    `${String(pack.slides.length + 2).padStart(2, '0')}-close.png`,
  ]
  await Promise.all(pngs.map((b, i) => writeFile(join(dir, names[i]), b)))
  await writeFile(join(dir, 'caption.txt'), pack.caption + '\n')
  await writeFile(join(dir, 'caption-ja.txt'), pack.captionJa + '\n')
  await writeFile(join(dir, 'alt-text.txt'), pack.altText.map((a, i) => `${names[i]}\t${a}`).join('\n') + '\n')
  await writeFile(join(dir, 'post.md'), postMd(pack, names))
  await writeFile(join(dir, 'pack.json'), JSON.stringify({ ...pack, files: names }, null, 2) + '\n')

  console.log(`✓ ${names.length} images + caption → ${dir}`)
  for (const s of pack.slides) console.log(`  · ${s.title} — ${s.house} (${s.milestoneShort})`)
  if (pack.skipped.length) console.log(`  (${pack.skipped.length} left out — see post.md)`)
}

main().catch((e) => {
  console.error(`✗ ${e instanceof Error ? e.message : e}`)
  process.exit(1)
})
