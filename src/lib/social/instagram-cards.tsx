/**
 * Instagram slides for F1 "This week on the world's stages" — rendered by the
 * site's own image engine (next/og → Satori), 1080×1350 (4:5 feed).
 *
 * The Printed Programme on a phone: warm paper, ink type, one velvet accent,
 * a brass hairline. Typographic only — no photography, no house logos
 * (playbook §1). Every line of copy comes from week-pack.ts; this file only
 * sets it.
 */
import React from 'react'
import { ImageResponse } from 'next/og'
import { BRASS, INK, INK_2, INK_3, PAPER, RULE, SANS, SERIF, VELVET, loadBrandFonts } from '../print-brand'
import { SITE_HOST } from '../site'
import { NIGHTS_TBC, NIGHTS_TBC_LONG, type RunSlide, type WeekPack } from './week-pack'

export const IG_SIZE = { width: 1080, height: 1350 }
const M = 96 // outer margin (playbook: ≥ 90 on a 1080 canvas)

const label = (color = VELVET): React.CSSProperties => ({
  fontFamily: SANS,
  fontWeight: 600,
  fontSize: 21,
  letterSpacing: 3.4,
  textTransform: 'uppercase',
  color,
  display: 'flex',
})

function Frame(props: { right: string; footRight: string; children: React.ReactNode }) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: PAPER,
        padding: `${M - 24}px ${M}px ${M - 30}px`,
        color: INK,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 42, display: 'flex' }}>
          première
        </div>
        <div style={label()}>{props.right}</div>
      </div>
      <div style={{ height: 2, background: INK, marginTop: 20, display: 'flex' }} />
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingTop: 52 }}>{props.children}</div>
      <div style={{ height: 1, background: RULE, display: 'flex' }} />
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          marginTop: 20,
          fontFamily: SANS,
          fontWeight: 500,
          fontSize: 21,
          letterSpacing: 0.6,
          color: INK_2,
        }}
      >
        <div style={{ display: 'flex' }}>{SITE_HOST.replace(/^www\./, '')}</div>
        <div style={{ display: 'flex' }}>{props.footRight}</div>
      </div>
    </div>
  )
}

function render(node: React.ReactElement) {
  return loadBrandFonts().then((fonts) => new ImageResponse(node, { ...IG_SIZE, fonts }))
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

/* ----------------------------------------------------------------- cover */

export function renderCover(pack: WeekPack) {
  const rows = pack.slides
  return render(
    <Frame right="Weekly · F1" footRight="Swipe for the week →">
      <div style={label()}>The week of {pack.week.label}</div>
      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 26 }}>
        <div style={{ fontFamily: SERIF, fontWeight: 400, fontSize: 136, height: 150, lineHeight: '150px', letterSpacing: -2, display: 'flex' }}>
          This week
        </div>
        <div
          style={{
            fontFamily: SERIF,
            fontStyle: 'italic',
            fontWeight: 400,
            fontSize: 136,
            height: 156,
            lineHeight: '150px',
            letterSpacing: -2,
            color: VELVET,
            display: 'flex',
          }}
        >
          on stage
        </div>
      </div>
      <div style={{ width: 120, height: 2, background: BRASS, marginTop: 30, marginBottom: 26, display: 'flex' }} />
      <div style={{ display: 'flex', flexDirection: 'column', borderTop: `1px solid ${RULE}` }}>
        {rows.map((s, i) => (
          <div
            key={s.id}
            style={{ display: 'flex', alignItems: 'baseline', padding: '15px 0', borderBottom: `1px solid ${RULE}` }}
          >
            <div style={{ ...label(), width: 62, fontSize: 19 }}>{String(i + 1).padStart(2, '0')}</div>
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              <div style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 36, lineHeight: 1.08, display: 'flex' }}>
                {clip(s.title, 30)}
              </div>
              <div style={{ fontFamily: SANS, fontSize: 21, color: INK_2, marginTop: 5, display: 'flex' }}>
                {clip(`${s.house} · ${s.city}`, 46)}
              </div>
            </div>
            <div style={{ fontFamily: SANS, fontWeight: 500, fontSize: 21, color: INK, display: 'flex' }}>
              {s.milestoneShort}
            </div>
          </div>
        ))}
      </div>
    </Frame>
  )
}

/* ------------------------------------------------------------- one run */

function titleSize(t: string) {
  if (t.length <= 12) return 128
  if (t.length <= 18) return 108
  if (t.length <= 28) return 88
  return 72
}

export function renderRunSlide(s: RunSlide, index: number, total: number, weekLabel: string) {
  return render(
    <Frame right={`${String(index).padStart(2, '0')} / ${String(total).padStart(2, '0')}`} footRight={weekLabel}>
      <div style={label()}>{`${s.kind} · ${s.city}`}</div>
      <div
        style={{
          fontFamily: SERIF,
          fontWeight: 600,
          fontSize: titleSize(s.title),
          lineHeight: 1.02,
          letterSpacing: -1.5,
          marginTop: 24,
          display: 'flex',
          flexWrap: 'wrap',
        }}
      >
        {clip(s.title, 56)}
      </div>
      {s.credits ? (
        <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 32, color: INK_2, marginTop: 18, display: 'flex' }}>
          {clip(s.credits, 60)}
        </div>
      ) : null}
      <div style={{ fontFamily: SANS, fontWeight: 500, fontSize: 30, marginTop: 30, display: 'flex' }}>{s.house}</div>
      {s.venue && s.venue !== s.house ? (
        <div style={{ fontFamily: SANS, fontSize: 25, color: INK_2, marginTop: 6, display: 'flex' }}>{s.venue}</div>
      ) : null}

      <div style={{ flex: 1, display: 'flex' }} />

      <div style={{ display: 'flex', flexDirection: 'column', borderTop: `2px solid ${INK}`, paddingTop: 28 }}>
        <div style={{ fontFamily: SERIF, fontWeight: 400, fontSize: 50, lineHeight: 1.1, display: 'flex', flexWrap: 'wrap' }}>
          {s.milestoneLabel}
        </div>
        <div style={{ fontFamily: SANS, fontSize: 24, color: INK_2, marginTop: 12, display: 'flex' }}>{s.runLabel}</div>

        <div style={{ height: 1, background: RULE, marginTop: 28, marginBottom: 24, display: 'flex' }} />
        <div style={label()}>Performances this week</div>
        {s.nights ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', marginTop: 14 }}>
            {s.nights.slice(0, 8).map((n) => (
              <div key={n.date + (n.time ?? '')} style={{ display: 'flex', width: '50%', fontFamily: SANS, fontSize: 26, padding: '6px 0' }}>
                <span style={{ fontWeight: 600 }}>{n.label}</span>
                <span style={{ color: INK_2, marginLeft: 14 }}>{n.time ?? 'time tbc'}</span>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 12 }}>
            <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 40, display: 'flex' }}>{NIGHTS_TBC}</div>
            <div style={{ fontFamily: SANS, fontSize: 22, lineHeight: 1.4, color: INK_2, marginTop: 8, display: 'flex' }}>
              {NIGHTS_TBC_LONG}
            </div>
          </div>
        )}

        {s.verifiedOn ? (
          <div style={{ display: 'flex', alignItems: 'center', marginTop: 26, fontFamily: SANS, fontWeight: 500, fontSize: 20, color: INK_2, marginBottom: 22 }}>
            <div style={{ width: 9, height: 9, background: BRASS, transform: 'rotate(45deg)', marginRight: 14, display: 'flex' }} />
            {`Verified${s.sourceHost ? ` with ${s.sourceHost}` : ''} · ${s.verifiedOn}`}
          </div>
        ) : null}
      </div>
    </Frame>
  )
}

/* ---------------------------------------------------------------- close */

export function renderClosing(pack: WeekPack) {
  const total = pack.slides.length + 2
  return render(
    <Frame right={`${String(total).padStart(2, '0')} / ${String(total).padStart(2, '0')}`} footRight={pack.week.label}>
      <div style={label()}>The full week</div>
      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 28 }}>
        <div style={{ fontFamily: SERIF, fontSize: 84, lineHeight: 1.06, letterSpacing: -1, display: 'flex' }}>
          {pack.allVerified ? 'Dates checked' : 'The whole week'}
        </div>
        <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 84, lineHeight: 1.06, letterSpacing: -1, color: VELVET, display: 'flex' }}>
          {pack.allVerified ? 'with each house.' : 'on one page.'}
        </div>
      </div>
      <div style={{ fontFamily: SANS, fontSize: 28, lineHeight: 1.45, color: INK_2, marginTop: 34, maxWidth: 780, display: 'flex' }}>
        Openings, final nights and the trip around them — the whole week on the world’s great stages.
      </div>
      <div style={{ display: 'flex', alignItems: 'center', marginTop: 52 }}>
        <div style={{ ...label(), border: `2px solid ${VELVET}`, padding: '16px 26px' }}>Link in bio</div>
        <div style={{ fontFamily: SANS, fontWeight: 500, fontSize: 30, marginLeft: 28, display: 'flex' }}>
          {`${SITE_HOST.replace(/^www\./, '')}/this-week`}
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex' }} />
      <div style={{ width: 120, height: 2, background: BRASS, marginBottom: 30, display: 'flex' }} />
      <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 128, lineHeight: 1, display: 'flex' }}>
        première
      </div>
      <div style={{ fontFamily: SANS, fontSize: 24, color: INK_3, marginTop: 30, marginBottom: 14, display: 'flex' }}>
        The world’s great stages — worth the journey.
      </div>
    </Frame>
  )
}

/** Every slide of the carousel, in order, as PNG bytes. */
export async function renderWeekCarousel(pack: WeekPack): Promise<Buffer[]> {
  const total = pack.slides.length + 2
  const images = [
    await renderCover(pack),
    ...(await Promise.all(pack.slides.map((s, i) => renderRunSlide(s, i + 2, total, pack.week.label)))),
    await renderClosing(pack),
  ]
  return Promise.all(images.map(async (r) => Buffer.from(await r.arrayBuffer())))
}
