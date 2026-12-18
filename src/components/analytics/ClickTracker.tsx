'use client'

/**
 * ClickTracker — the few clicks that tell us whether première works, sent as
 * Vercel Web Analytics custom events (cookieless; no personal data):
 *
 *   Partner click  { need, partner, live, page }  — every travel link (Stay,
 *                  flights, trains, tours…): PartnerChoice tags its anchors.
 *   Tickets click  { page }                       — an outbound link to a box
 *                  office (anchor marked data-track="tickets", or an external
 *                  link reading Tickets / Box office / Book tickets).
 *
 * One delegated listener (capture phase, so a panel closing on click cannot
 * swallow it) — no per-link wiring. Trip planner completion is sent by
 * <TrackEvent> on the results page.
 */
import { useEffect } from 'react'
import { track } from '@vercel/analytics'

const TICKET_WORDS = /\b(tickets?|box office|book tickets)\b/i

function pageKind(path: string): string {
  const first = path.split('/')[1] || 'home'
  return first.slice(0, 24)
}

export default function ClickTracker() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a')
      if (!a || !a.href) return
      const page = pageKind(window.location.pathname)
      if (a.dataset.partner) {
        track('Partner click', {
          need: a.dataset.need ?? 'unknown',
          partner: a.dataset.partner,
          live: a.dataset.live === '1',
          page,
        })
        return
      }
      let external = false
      try {
        external = new URL(a.href).host !== window.location.host
      } catch {
        return
      }
      if (a.dataset.track === 'tickets' || (external && TICKET_WORDS.test(a.textContent ?? ''))) {
        track('Tickets click', { page })
      }
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])
  return null
}
