'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import DayCalendar from './DayCalendar'
import Link from 'next/link'
import { CALENDAR_OPEN_EVENT, opensCalendarDrawer } from '@/lib/day-calendar'
import type { Run } from '@/lib/season'

/**
 * The calendar as a drawer from the right, over a dimmed page. Any internal
 * link to /calendar/days opens it in place (the menu item, the phone sheet);
 * without JavaScript, or with a modifier key, the link goes to the page.
 * The runs load once, on first open (/api/calendar-runs, hourly).
 */

type Data = { today: string; runs: Run[] }
let cache: Promise<Data | null> | null = null
const load = () =>
  (cache ??= fetch('/api/calendar-runs')
    .then((r) => {
      if (r.ok) return r.json() as Promise<Data>
      cache = null // a bad response is retried on the next open
      return null
    })
    .catch(() => {
      cache = null
      return null
    }))

export default function CalendarDrawer() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const navigated = useRef(false)

  const show = useCallback((trigger: HTMLElement) => {
    // Return focus to something that stays on screen: the menu toggle or tab
    // whose (soon closed) menu held the link, else the link itself.
    const menu = trigger.closest('#tab-sheet, [id^="menu-"]')
    opener.current =
      (menu?.id === 'tab-sheet'
        ? document.querySelector<HTMLElement>('nav[aria-label="Sections"] [aria-controls="tab-sheet"]')
        : menu
          ? document.querySelector<HTMLElement>(`[aria-controls="${menu.id}"]`)
          : null) ?? trigger
    navigated.current = false
    setMounted(true)
    setOpen(true)
    setFailed(false)
    window.dispatchEvent(new Event(CALENDAR_OPEN_EVENT))
    void load().then((d) => {
      if (d) setData(d)
      else setFailed(true)
    })
  }, [])

  // Links to the calendar open the drawer instead (not on the calendar page itself).
  useEffect(() => {
    document.documentElement.dataset.calendarDrawer = 'ready'
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || !opensCalendarDrawer(a, new URL(a.href, location.href))) return
      e.preventDefault()
      show(a)
    }
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('click', onClick, true)
      delete document.documentElement.dataset.calendarDrawer
    }
  }, [show])

  // Leaving the page (a Details link) closes it — focus stays with the new page.
  useEffect(() => {
    navigated.current = true
    setOpen(false)
  }, [pathname])

  // While open: Escape closes, the page behind does not scroll, focus moves in and back.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target as Element)?.closest?.('[role="listbox"]')) setOpen(false)
      // Keep Tab inside the dialog.
      if (e.key === 'Tab' && panel.current) {
        const items = [...panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex="0"]')].filter(
          (el) => el.offsetParent !== null
        )
        if (!items.length) return
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('button[aria-label="Close calendar"]')?.focus())
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
      if (!navigated.current) opener.current?.focus?.()
    }
  }, [open])

  // The loading screen's close button gives way to the calendar's: keep focus inside.
  useEffect(() => {
    if (open && data) panel.current?.querySelector<HTMLElement>('button[aria-label="Close calendar"]')?.focus()
  }, [open, data])

  if (!mounted) return null

  return (
    <>
      <div
        aria-hidden
        onClick={() => setOpen(false)}
        className={clsx(
          'fixed inset-0 z-[70] bg-[rgba(25,23,20,0.4)] transition-opacity motion-reduce:transition-none',
          open ? 'opacity-100 duration-in ease-soft' : 'opacity-0 pointer-events-none duration-out ease-soft-in'
        )}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Calendar"
        aria-hidden={!open}
        className={clsx(
          'fixed inset-y-0 right-0 z-[71] w-full md:w-[min(1080px,94vw)] bg-stage md:border-l md:border-ivory overflow-y-auto md:overflow-hidden',
          'transition-[transform,visibility] motion-reduce:transition-none',
          open ? 'translate-x-0 duration-in ease-soft' : 'translate-x-full invisible duration-out ease-soft-in'
        )}
      >
        {data ? (
          <DayCalendar runs={data.runs} today={data.today} variant="drawer" onClose={() => setOpen(false)} />
        ) : (
          <div className="p-8">
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close calendar"
              className="absolute top-3 right-3 md:top-5 md:right-5 w-11 h-11 rounded-full flex items-center justify-center border border-ivory/30"
            >
              ×
            </button>
            <p className="eyebrow">Calendar</p>
            <p className="mt-4 font-serif text-2xl">{failed ? 'The calendar could not load.' : 'Opening the season…'}</p>
            {failed && (
              <Link href="/calendar/days" data-calendar-page className="mt-3 inline-block underline underline-offset-4">
                Open the calendar page
              </Link>
            )}
          </div>
        )}
      </div>
    </>
  )
}
