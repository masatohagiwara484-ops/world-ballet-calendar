'use client'

/**
 * PartnerChoice — every travel button on the site. It looks exactly like the
 * link it replaces (same className, same children); what changes is the click:
 *
 *  - one site for this need → it IS that link (opens the partner directly);
 *  - two to four sites      → the click opens a short list of those sites,
 *    each already set to the city and dates, plus the disclosure line.
 *
 * The list only ever holds sites for the need the button names (Hotels shows
 * hotel sites — never an eSIM). Options come from partnerOptions() in
 * src/lib/affiliate.ts. The site the traveller picked last time for the same
 * need is listed first (kept in this browser only — nothing is sent to us).
 *
 * Desktop: a small panel under the button. Phone (<640px): a sheet from the
 * bottom. Esc, a click outside or Tab-ing out closes it; on scroll the panel
 * follows its button. No motion beyond the panel appearing (Brand Charter §3).
 *
 * Layering: above the venue map's Leaflet panes and controls (z 400–1000),
 * which sit in the root stacking context. Keyboard: the phone sheet keeps
 * Tab inside itself; the desktop panel hands focus back to its button when
 * Tab or Shift+Tab leaves either end, so the page order continues from there.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { ArrowUpRight, X } from 'lucide-react'
import type { PartnerOption } from '@/lib/affiliate'

const SPONSORED = 'noopener noreferrer sponsored'
const PANEL_WIDTH = 340
const SHEET_BELOW = 640
const MEMORY_KEY = (need: string) => `premiere:partner:${need}`

interface Props {
  /** The sites for this need, best first (partnerOptions()). */
  options: PartnerOption[]
  /** Short name of the need, used for the remembered choice: "hotels". */
  need: string
  /** Heading of the list: "Hotels · Vienna, 18–20 Dec". */
  title: string
  className?: string
  style?: CSSProperties
  children: ReactNode
  /** Accessible name when the children are not text. */
  'aria-label'?: string
}

function remembered(need: string): string | null {
  try {
    return window.localStorage.getItem(MEMORY_KEY(need))
  } catch {
    return null
  }
}

function remember(need: string, id: string) {
  try {
    window.localStorage.setItem(MEMORY_KEY(need), id)
  } catch {
    /* private mode — the order simply resets */
  }
}

export default function PartnerChoice({ options, need, title, className, style, children, ...rest }: Props) {
  const [open, setOpen] = useState(false)
  const [ordered, setOrdered] = useState(options)
  const [last, setLast] = useState<string | null>(null)
  const [sheet, setSheet] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const headingId = useId()

  const close = useCallback((refocus: boolean) => {
    setOpen(false)
    setPos(null)
    if (refocus) trigger.current?.focus()
  }, [])

  const openList = () => {
    const prior = remembered(need)
    setLast(prior && options.some((o) => o.id === prior) ? prior : null)
    setOrdered(
      prior ? [...options].sort((a, b) => Number(b.id === prior) - Number(a.id === prior)) : options
    )
    setSheet(window.innerWidth < SHEET_BELOW)
    setOpen(true)
  }

  // Place the desktop panel under the button (above it when there is no
  // room); it follows the button while the page scrolls, and closes once the
  // button has left the screen.
  const place = useCallback(() => {
    if (!trigger.current || !panel.current) return
    const r = trigger.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    if (r.bottom < 0 || r.top > vh) {
      close(false)
      return
    }
    const h = panel.current.offsetHeight
    const left = Math.min(Math.max(12, r.left), vw - PANEL_WIDTH - 12)
    const below = r.bottom + 8
    const top = below + h > vh - 12 && r.top - 8 - h > 12 ? r.top - 8 - h : below
    setPos({ top, left })
  }, [close])

  useLayoutEffect(() => {
    if (open && !sheet) place()
  }, [open, sheet, place])

  // Focus the first site on open; close on Esc, outside click, scroll, resize.
  useEffect(() => {
    if (!open) return
    panel.current?.querySelector<HTMLElement>('a[href]')?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(true)
    }
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!panel.current?.contains(t) && !trigger.current?.contains(t)) close(false)
    }
    let frame = 0
    const onScroll = (e: Event) => {
      if (sheet || panel.current?.contains(e.target as Node)) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(place)
    }
    // Phone browsers fire resize when the address bar collapses: the sheet
    // only closes when the layout actually switches to the desktop panel.
    const onResize = () => {
      if (!sheet || window.innerWidth >= SHEET_BELOW) close(false)
    }
    // The sheet holds the page still behind it.
    const overflow = document.body.style.overflow
    if (sheet) document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(frame)
      if (sheet) document.body.style.overflow = overflow
    }
  }, [open, sheet, close, place])

  // Tab at either end of the list: the sheet cycles, the panel returns focus
  // to its button (Shift+Tab stops there; Tab carries on from it).
  const onPanelKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !panel.current) return
    const items = Array.from(panel.current.querySelectorAll<HTMLElement>('a[href], button'))
    if (items.length === 0) return
    const first = items[0]
    const lastItem = items[items.length - 1]
    const atStart = document.activeElement === first
    const atEnd = document.activeElement === lastItem
    if (sheet) {
      if (e.shiftKey && atStart) {
        e.preventDefault()
        lastItem.focus()
      } else if (!e.shiftKey && atEnd) {
        e.preventDefault()
        first.focus()
      }
      return
    }
    if (e.shiftKey && atStart) {
      e.preventDefault()
      close(true)
    } else if (!e.shiftKey && atEnd) {
      // Focus the button without cancelling the Tab: the browser then moves
      // on to whatever follows the button in the page.
      close(true)
    }
  }

  if (options.length === 0) return null

  // One site: the button is simply that link.
  if (options.length === 1) {
    const only = options[0]
    return (
      <a
        href={only.href}
        target="_blank"
        rel={SPONSORED}
        className={className}
        style={style}
        aria-label={rest['aria-label']}
        data-need={need}
        data-partner={only.id}
        data-live={only.live ? '1' : '0'}
        onClick={() => remember(need, only.id)}
      >
        {children}
      </a>
    )
  }

  const list = open && (
    <>
      {sheet && <div aria-hidden className="fixed inset-0 z-[1100] bg-[rgba(25,23,20,0.3)] motion-safe:animate-soft-in" />}
      <div
        ref={panel}
        role="dialog"
        aria-modal={sheet || undefined}
        aria-labelledby={headingId}
        onKeyDown={onPanelKey}
        onBlur={(e) => {
          const next = e.relatedTarget as Node | null
          if (next && !panel.current?.contains(next) && !trigger.current?.contains(next)) close(false)
        }}
        style={
          sheet
            ? undefined
            : { width: PANEL_WIDTH, top: pos?.top ?? -9999, left: pos?.left ?? -9999 }
        }
        className={
          sheet
            ? 'fixed inset-x-0 bottom-0 z-[1101] max-h-[85vh] overflow-y-auto bg-stage-elevated border-t border-ivory rounded-t-[6px] pb-[max(16px,env(safe-area-inset-bottom))] text-ivory motion-safe:animate-sheet-up'
            : 'fixed z-[1101] bg-stage-elevated border border-ivory rounded-[6px] text-ivory motion-safe:animate-rise-in'
        }
      >
        <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3">
          <p id={headingId} className="eyebrow">
            {title}
          </p>
          <button
            type="button"
            onClick={() => close(true)}
            aria-label="Close"
            className="-mt-2 -mr-2 w-11 h-11 shrink-0 inline-flex items-center justify-center rounded-full hover:bg-stage-raised transition-colors duration-300 outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <X size={17} aria-hidden />
          </button>
        </div>
        <ul className="border-t border-ivory">
          {ordered.map((o) => (
            <li key={o.id} className="border-b border-[rgba(25,23,20,0.16)] last:border-b-0">
              <a
                href={o.href}
                target="_blank"
                rel={SPONSORED}
                data-need={need}
                data-partner={o.id}
                data-live={o.live ? '1' : '0'}
                onClick={() => {
                  remember(need, o.id)
                  close(false)
                }}
                className="group flex items-center gap-3 px-4 py-3 min-h-[60px] hover:bg-stage-raised focus-visible:bg-stage-raised outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold transition-colors duration-300"
              >
                <span className="flex-1 min-w-0">
                  <span className="flex items-baseline gap-2">
                    <span className="font-serif text-xl leading-tight group-hover:text-gold group-focus-visible:text-gold transition-colors duration-300">{o.name}</span>
                    {o.id === last && (
                      <span className="text-[11px] font-semibold tracking-[0.12em] uppercase text-ivory/60">
                        Last used
                      </span>
                    )}
                  </span>
                  <span className="block text-[13px] leading-snug text-ivory/75 line-clamp-2">{o.note}</span>
                  {o.precision === 'start' && (
                    <span className="block text-[12px] leading-snug text-ivory/60">
                      Opens their start page — choose the place and dates there.
                    </span>
                  )}
                </span>
                <ArrowUpRight size={16} aria-hidden className="shrink-0 text-ivory/60 group-hover:text-gold transition-colors duration-300" />
              </a>
            </li>
          ))}
        </ul>
        <p className="px-4 py-3 border-t border-ivory text-xs leading-relaxed text-ivory/65">
          Partner links — we may earn a commission, at no cost to you.{' '}
          <Link href="/disclosure" className="inline-block py-2 -my-2 underline hover:text-gold transition-colors duration-300 outline-none focus-visible:ring-2 focus-visible:ring-gold">
            How we earn
          </Link>
        </p>
      </div>
    </>
  )

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={rest['aria-label']}
        onClick={() => (open ? close(false) : openList())}
        className={className}
        style={style}
      >
        {children}
      </button>
      {list && createPortal(list, document.body)}
    </>
  )
}
