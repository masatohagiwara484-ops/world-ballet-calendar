'use client'

/**
 * ConsentBanner — asks once whether two third parties may load: the affiliate
 * network's site script (Travelpayouts) and Google Maps. A flat print strip on
 * the bottom edge (above the phone tab bar), never a wall over the page; it
 * fades in and out on the site's one curve. "Cookie settings" in the footer
 * reopens it. Choice stored in this browser only (src/lib/consent.ts).
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CONSENT_OPEN_EVENT, readConsent, saveConsent, type Consent } from '@/lib/consent'

export default function ConsentBanner() {
  const [open, setOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    if (readConsent() == null) setOpen(true)
    const reopen = () => {
      setLeaving(false)
      setOpen(true)
    }
    window.addEventListener(CONSENT_OPEN_EVENT, reopen)
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen)
  }, [])

  const choose = (c: Consent) => {
    saveConsent(c)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return setOpen(false)
    setLeaving(true)
    window.setTimeout(() => setOpen(false), 350)
  }

  if (!open) return null

  return (
    <section
      role="region"
      aria-label="Cookie choices"
      className={`fixed inset-x-0 bottom-[var(--tabbar)] z-[90] border-t border-ivory bg-stage-elevated px-4 md:px-8 py-4 transition-opacity duration-out ease-soft motion-safe:animate-soft-in ${leaving ? 'opacity-0' : 'opacity-100'}`}
    >
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center gap-3 md:gap-8">
        <p className="text-sm text-ivory/85 leading-relaxed md:flex-1">
          We use no advertising trackers. Two outside services can set their own cookies: our travel-affiliate network,
          which credits bookings made through our links, and Google Maps on venue pages. Allow them, or keep to the
          essentials — the site and every link work either way.{' '}
          <Link href="/privacy" className="underline underline-offset-4 hover:text-gold">
            Privacy
          </Link>
        </p>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={() => choose('essential')}
            className="h-11 px-5 rounded-full border border-ivory text-sm font-medium hover:bg-stage-deep transition-colors"
          >
            Essentials only
          </button>
          <button
            type="button"
            onClick={() => choose('all')}
            className="h-11 px-5 rounded-full bg-ivory text-stage text-sm font-semibold hover:bg-gold transition-colors"
          >
            Allow both
          </button>
        </div>
      </div>
    </section>
  )
}
