/**
 * Shared Open Graph card renderer — the brand image behind every share.
 *
 * When a première link is posted to X / LINE / iMessage / Slack / WhatsApp, the
 * platform renders the page's OG image as a preview card. This builds that card
 * on the fly per page (1200×630) in the house style — deep ink, champagne gold,
 * the première wordmark — so every shared link is, in effect, a branded ad.
 *
 * Typography: titles/wordmark/subtitle use the brand serif (Playfair Display,
 * bundled as static TTFs and loaded via next/og's `fonts` option). The small
 * uppercase eyebrow / footer stay in next/og's bundled sans for legibility at
 * letter-spacing — mirroring the site (Playfair headings + sans labels).
 *
 * SWAPPING THE FONT (expected to change): replace the files in ./fonts and, if
 * the family changes, update SERIF_FAMILY + the two file names in loadFonts().
 * Nothing else needs to change.
 */
import { ImageResponse } from 'next/og'
import { SITE_HOST } from '@/lib/site'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const OG_SIZE = { width: 1200, height: 630 }
export const OG_CONTENT_TYPE = 'image/png'

/** Brand serif family name referenced by the card's serif elements. */
const SERIF_FAMILY = 'Playfair Display'

const INK = '#0B0B0D'
const GOLD = '#A07A3F'
const GOLD_SOFT = '#C9A84C'
const CREAM = '#F5F0E6'
const CREAM_DIM = 'rgba(245,240,230,0.62)'

// Resolved from the project root at RUNTIME. (import.meta.url is baked in at
// build time as /vercel/path0/…, which does not exist in the function — every
// OG card 500'd.) outputFileTracingIncludes ships the files to <cwd>/src/lib/fonts.
const FONT_DIR = join(process.cwd(), 'src', 'lib', 'fonts')

type FontDef = { name: string; data: Buffer; weight: 400 | 700; style: 'normal' }
let fontsPromise: Promise<FontDef[]> | null = null

/** Load + cache the bundled serif TTFs (read once per lambda). readFile works
 *  on the Node runtime at build AND at runtime; next.config's
 *  outputFileTracingIncludes guarantees the .ttf files ship to the Vercel
 *  serverless bundle. */
function loadFonts(): Promise<FontDef[]> {
  if (!fontsPromise) {
    fontsPromise = Promise.all([
      readFile(join(FONT_DIR, 'Playfair-400.ttf')),
      readFile(join(FONT_DIR, 'Playfair-700.ttf')),
    ])
      .then(([r, b]): FontDef[] => [
        { name: SERIF_FAMILY, data: r, weight: 400, style: 'normal' },
        { name: SERIF_FAMILY, data: b, weight: 700, style: 'normal' },
      ])
      // A missing font degrades the card to next/og's default face — never a 500.
      .catch((err) => {
        console.error('[og] serif fonts unavailable, using the default face', err)
        return []
      })
  }
  return fontsPromise
}

export interface OgCardOptions {
  /** Small uppercase line above the title ("BALLET · THE ROYAL BALLET"). */
  eyebrow?: string
  /** The headline (work / performance / city / company name). */
  title: string
  /** Secondary line under the title (composer, dates, country…). */
  subtitle?: string
  /** A jewel-tone accent wash for the corner glow (defaults to navy). */
  accent?: string
}

/** Deterministic jewel accent so the same entity always gets the same wash. */
const ACCENTS = ['#1B2A4A', '#1A3A2E', '#4A1F2E', '#2D1B4E']
export function accentFor(key: string): string {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h << 5) - h + key.charCodeAt(i)
  return ACCENTS[Math.abs(h) % ACCENTS.length]
}

/** Render a branded OG card to an ImageResponse. */
export async function renderOgCard(opts: OgCardOptions): Promise<ImageResponse> {
  const accent = opts.accent ?? '#1B2A4A'
  // Clamp the title so very long names stay on the card.
  const title = opts.title.length > 64 ? `${opts.title.slice(0, 63)}…` : opts.title
  const fonts = await loadFonts()

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: INK,
          padding: '72px 80px',
          position: 'relative',
        }}
      >
        {/* Jewel + gold corner glow */}
        <div
          style={{
            position: 'absolute',
            top: -260,
            right: -200,
            width: 760,
            height: 760,
            borderRadius: 760,
            background: `radial-gradient(circle, ${accent} 0%, rgba(11,11,13,0) 70%)`,
            display: 'flex',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: -160,
            right: -120,
            width: 520,
            height: 520,
            borderRadius: 520,
            background: 'radial-gradient(circle, rgba(160,122,63,0.22) 0%, rgba(11,11,13,0) 70%)',
            display: 'flex',
          }}
        />

        {/* Wordmark */}
        <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
          <div
            style={{
              color: GOLD,
              fontFamily: SERIF_FAMILY,
              fontWeight: 700,
              fontSize: 36,
              letterSpacing: 4,
            }}
          >
            première
          </div>
          {/* Gold diamond drawn as a rotated square (no special glyph → no font fetch). */}
          <div
            style={{
              width: 12,
              height: 12,
              marginLeft: 20,
              background: GOLD_SOFT,
              transform: 'rotate(45deg)',
              display: 'flex',
            }}
          />
        </div>

        {/* Title block */}
        <div style={{ display: 'flex', flexDirection: 'column', position: 'relative' }}>
          {opts.eyebrow ? (
            <div
              style={{
                color: GOLD_SOFT,
                fontSize: 24,
                letterSpacing: 8,
                textTransform: 'uppercase',
                marginBottom: 22,
                display: 'flex',
              }}
            >
              {opts.eyebrow}
            </div>
          ) : null}
          <div
            style={{
              color: CREAM,
              fontFamily: SERIF_FAMILY,
              fontWeight: 700,
              fontSize: title.length > 30 ? 78 : 100,
              lineHeight: 1.05,
              display: 'flex',
            }}
          >
            {title}
          </div>
          {opts.subtitle ? (
            <div
              style={{
                color: CREAM_DIM,
                fontFamily: SERIF_FAMILY,
                fontWeight: 400,
                fontSize: 36,
                marginTop: 26,
                display: 'flex',
              }}
            >
              {opts.subtitle}
            </div>
          ) : null}
        </div>

        {/* Footer rule + tagline */}
        <div style={{ display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <div style={{ width: 90, height: 2, background: GOLD, marginBottom: 22, display: 'flex' }} />
          <div style={{ color: CREAM_DIM, fontSize: 24, letterSpacing: 3, display: 'flex' }}>
            the world&rsquo;s great stages — worth the journey
          </div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts }
  )
}

export interface WeekCardItem {
  /** Short date label, e.g. "24 Jun" or "24–28 Jun". */
  date: string
  title: string
  company: string
  /** "ballet" | "opera" — drives the tiny dot colour. */
  kind?: 'ballet' | 'opera'
}

/**
 * Render the "this week on stage" share card (#10) — a multi-performance card
 * for social. Unlike renderOgCard (one entity), this lists the week's run so the
 * image itself is the content people share: beautiful, current, uniquely ours.
 */
export async function renderWeekCard(opts: {
  rangeLabel: string
  items: WeekCardItem[]
}): Promise<ImageResponse> {
  const fonts = await loadFonts()
  const rows = opts.items.slice(0, 3)
  const extra = opts.items.length - rows.length

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: INK,
          padding: '56px 80px',
          position: 'relative',
        }}
      >
        {/* Gold corner glow */}
        <div
          style={{
            position: 'absolute',
            top: -240,
            right: -200,
            width: 720,
            height: 720,
            borderRadius: 720,
            background: 'radial-gradient(circle, rgba(160,122,63,0.20) 0%, rgba(11,11,13,0) 70%)',
            display: 'flex',
          }}
        />

        {/* Header: wordmark + eyebrow */}
        <div style={{ display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <div style={{ color: GOLD, fontFamily: SERIF_FAMILY, fontWeight: 700, fontSize: 32, letterSpacing: 4 }}>
              première
            </div>
            <div style={{ width: 10, height: 10, marginLeft: 16, background: GOLD_SOFT, transform: 'rotate(45deg)', display: 'flex' }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 22 }}>
            <div style={{ color: CREAM, fontFamily: SERIF_FAMILY, fontWeight: 700, fontSize: 56, lineHeight: 1.0, display: 'flex' }}>
              This week on stage
            </div>
            <div style={{ color: GOLD_SOFT, fontSize: 25, letterSpacing: 2, display: 'flex' }}>
              {opts.rangeLabel}
            </div>
          </div>
        </div>

        {/* Performance rows */}
        <div style={{ display: 'flex', flexDirection: 'column', position: 'relative', marginTop: 8 }}>
          {rows.length === 0 ? (
            <div style={{ color: CREAM_DIM, fontFamily: SERIF_FAMILY, fontSize: 36, display: 'flex' }}>
              The new season is being announced.
            </div>
          ) : (
            rows.map((it, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  paddingTop: 15,
                  paddingBottom: 15,
                  borderTop: i === 0 ? '1px solid rgba(245,240,230,0.16)' : 'none',
                  borderBottom: '1px solid rgba(245,240,230,0.16)',
                }}
              >
                <div style={{ color: GOLD, fontSize: 23, width: 148, display: 'flex' }}>{it.date}</div>
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div style={{ color: CREAM, fontFamily: SERIF_FAMILY, fontWeight: 700, fontSize: 35, lineHeight: 1.1, display: 'flex' }}>
                    {it.title.length > 42 ? `${it.title.slice(0, 41)}…` : it.title}
                  </div>
                  <div style={{ color: CREAM_DIM, fontSize: 21, marginTop: 3, display: 'flex' }}>{it.company}</div>
                </div>
              </div>
            ))
          )}
          {extra > 0 ? (
            <div style={{ color: GOLD_SOFT, fontSize: 22, marginTop: 14, display: 'flex' }}>
              +{extra} more this week
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
          <div style={{ color: CREAM_DIM, fontSize: 22, letterSpacing: 3, display: 'flex' }}>
            {SITE_HOST}
          </div>
          <div style={{ color: CREAM_DIM, fontSize: 22, letterSpacing: 3, display: 'flex' }}>
            discover · plan · book
          </div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts }
  )
}
