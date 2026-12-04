/**
 * Shared Open Graph card renderer — the brand image behind every share.
 *
 * When a première link is posted to X / LINE / iMessage / Slack / WhatsApp /
 * an Instagram DM, the platform renders the page's OG image as a preview card.
 * This builds that card per page (1200×630) in The Printed Programme — warm
 * paper, ink type, one velvet accent, a brass hairline; Bodoni Moda + Inter —
 * so a shared link looks like the site it opens (ROADMAP S2).
 *
 * Tokens + fonts: src/lib/print-brand.ts (shared with the Instagram renderer).
 */
// React in scope so the same renderer also runs from plain tsx scripts.
import React from 'react'
import { ImageResponse } from 'next/og'
import { SITE_HOST } from '@/lib/site'
import { BRASS, INK, INK_2, PAPER, RULE, SANS, SERIF, VELVET, loadBrandFonts } from '@/lib/print-brand'

export const OG_SIZE = { width: 1200, height: 630 }
export const OG_CONTENT_TYPE = 'image/png'

const HOST = SITE_HOST.replace(/^www\./, '')

export interface OgCardOptions {
  /** Small uppercase line above the title ("BALLET · THE ROYAL BALLET"). */
  eyebrow?: string
  /** The headline (work / performance / city / company name). */
  title: string
  /** Secondary line under the title (composer, dates, country…). */
  subtitle?: string
  /** Kept for call-site compatibility; the print system has one accent (velvet). */
  accent?: string
}

/** Deterministic per-entity key (kept for call-site compatibility). */
const ACCENTS = ['#1B2A4A', '#1A3A2E', '#4A1F2E', '#2D1B4E']
export function accentFor(key: string): string {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h << 5) - h + key.charCodeAt(i)
  return ACCENTS[Math.abs(h) % ACCENTS.length]
}

const LABEL: React.CSSProperties = {
  fontFamily: SANS,
  fontWeight: 600,
  fontSize: 20,
  letterSpacing: 3.2,
  textTransform: 'uppercase',
  color: VELVET,
  display: 'flex',
}

function Masthead({ right }: { right?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 40, color: INK, display: 'flex' }}>
          première
        </div>
        {right ? <div style={LABEL}>{right}</div> : null}
      </div>
      <div style={{ height: 2, background: INK, marginTop: 16, display: 'flex' }} />
    </div>
  )
}

function Footer({ left }: { left: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: 1, background: RULE, display: 'flex' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 16 }}>
        <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 24, color: INK_2, display: 'flex' }}>{left}</div>
        <div style={{ fontFamily: SANS, fontWeight: 500, fontSize: 20, color: INK_2, display: 'flex' }}>{HOST}</div>
      </div>
    </div>
  )
}

const frame = {
  width: '100%',
  height: '100%',
  display: 'flex',
  flexDirection: 'column' as const,
  justifyContent: 'space-between',
  background: PAPER,
  padding: '44px 72px 38px',
}

/** Render a branded OG card to an ImageResponse. */
export async function renderOgCard(opts: OgCardOptions): Promise<ImageResponse> {
  // Clamp the title so very long names stay on the card.
  const title = opts.title.length > 64 ? `${opts.title.slice(0, 63)}…` : opts.title
  const fonts = await loadBrandFonts()

  return new ImageResponse(
    (
      <div style={frame}>
        <Masthead />
        {/* Centred, so a square crop (WhatsApp, iMessage thumbnails) still shows the title. */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
          {opts.eyebrow ? <div style={{ ...LABEL, marginBottom: 20 }}>{opts.eyebrow}</div> : null}
          <div
            style={{
              color: INK,
              fontFamily: SERIF,
              fontWeight: 600,
              fontSize: title.length > 40 ? 62 : title.length > 22 ? 78 : 96,
              lineHeight: 1.04,
              letterSpacing: -1,
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            {title}
          </div>
          {opts.subtitle ? (
            <div style={{ color: INK_2, fontFamily: SANS, fontSize: 28, marginTop: 22, display: 'flex' }}>{opts.subtitle}</div>
          ) : null}
          <div style={{ width: 110, height: 2, background: BRASS, marginTop: 28, display: 'flex' }} />
        </div>
        <Footer left="The world’s great stages — worth the journey." />
      </div>
    ),
    { ...OG_SIZE, fonts }
  )
}

export interface WeekCardItem {
  /** Short date line — a true statement about the run, e.g. "Opens Wed 9 Dec". */
  date: string
  title: string
  company: string
  /** "ballet" | "opera" (informational). */
  kind?: 'ballet' | 'opera'
}

/**
 * Render the "this week on stage" share card (#10) — a multi-performance card
 * for social. Unlike renderOgCard (one entity), this lists the week's runs so
 * the image itself is the content people share. Row dates come from the
 * caller and must follow src/lib/nights.ts (no run shown as nightly).
 */
export async function renderWeekCard(opts: {
  rangeLabel: string
  items: WeekCardItem[]
  /** Total runs this week, when more exist than `items` shows. */
  total?: number
  /** Every listed run carries last_verified — only then claim it. */
  allVerified?: boolean
}): Promise<ImageResponse> {
  const fonts = await loadBrandFonts()
  const rows = opts.items.slice(0, 3)
  const extra = (opts.total ?? opts.items.length) - rows.length

  return new ImageResponse(
    (
      <div style={frame}>
        <Masthead right={opts.rangeLabel} />
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontFamily: SERIF, fontSize: 46, lineHeight: 1, color: INK, display: 'flex', marginBottom: 10 }}>
            <span>This week</span>
            <span style={{ fontStyle: 'italic', color: VELVET, marginLeft: 16 }}>on stage</span>
          </div>
          {rows.length === 0 ? (
            <div style={{ color: INK_2, fontFamily: SERIF, fontStyle: 'italic', fontSize: 34, display: 'flex' }}>
              The new season is being announced.
            </div>
          ) : (
            rows.map((it, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '7px 0',
                  borderTop: i === 0 ? `1px solid ${RULE}` : 'none',
                  borderBottom: `1px solid ${RULE}`,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 36, lineHeight: 1.1, color: INK, display: 'flex' }}>
                    {it.title.length > 34 ? `${it.title.slice(0, 33)}…` : it.title}
                  </div>
                  <div style={{ fontFamily: SANS, fontSize: 22, color: INK_2, marginTop: 2, display: 'flex' }}>
                    {it.company.length > 56 ? `${it.company.slice(0, 55)}…` : it.company}
                  </div>
                </div>
                <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 24, color: INK, display: 'flex' }}>{it.date}</div>
              </div>
            ))
          )}
          {extra > 0 ? (
            <div style={{ fontFamily: SANS, fontWeight: 500, fontSize: 19, color: VELVET, marginTop: 12, display: 'flex' }}>
              +{extra} more this week
            </div>
          ) : null}
        </div>
        <Footer left={opts.allVerified ? 'Dates checked with each house.' : 'From each house’s published season.'} />
      </div>
    ),
    { ...OG_SIZE, fonts }
  )
}
