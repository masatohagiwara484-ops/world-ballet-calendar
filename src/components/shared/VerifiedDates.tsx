/**
 * VerifiedDates — the visible trust signal: when we last checked a run against
 * the house's official listing, and a link to that listing.
 *
 * Every confirmation moves the date (crawl match, cache hit, owner approval —
 * `last_checked`, migration 014), so it reads as the honest age of the data.
 * Words and thresholds come from src/lib/freshness.ts, never written here:
 *   fresh  → "Checked against the official site · 8 Dec 2026"
 *   aging  → "Last checked … · 3 Oct 2026 — please reconfirm with the house"
 *   none   → the source link alone, with no check claimed; nothing without one.
 *
 * Two sizes: `full` (a line on the performance page) and `compact` (one quiet
 * line under a list row).
 */
import { Check, Link2 } from 'lucide-react'
import { checkedAt, formatCheckDate, freshnessLine, freshnessOf } from '@/lib/freshness'

interface Props {
  run: { last_checked?: string | null; last_verified?: string | null; source_url?: string | null }
  variant?: 'full' | 'compact'
  className?: string
}

export default function VerifiedDates({ run, variant = 'full', className = '' }: Props) {
  const at = checkedAt(run)
  const aging = freshnessOf(run) === 'aging'
  const source = run.source_url ?? null

  if (variant === 'compact') {
    if (!at) return null
    return (
      <p className={`inline-flex items-center gap-1 text-xs ${aging ? 'text-gold' : 'text-ivory/60'} ${className}`}>
        <Check size={12} aria-hidden className="shrink-0" />
        {aging ? `Last checked ${formatCheckDate(at)} · reconfirm with the house` : `Checked ${formatCheckDate(at)}`}
      </p>
    )
  }

  if (!at) {
    if (!source) return null
    return (
      <a
        href={source}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className={`inline-flex items-center gap-1.5 underline-offset-4 hover:underline ${className}`}
      >
        <Link2 size={14} aria-hidden className="shrink-0 text-gold" />
        Listing from the official source
      </a>
    )
  }

  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1.5 ${aging ? 'text-gold' : ''} ${className}`}>
      <Check size={14} aria-hidden className="shrink-0 text-gold" />
      {freshnessLine(run)}
      {source && (
        <>
          {' · '}
          <a href={source} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">
            official source
          </a>
        </>
      )}
    </span>
  )
}
