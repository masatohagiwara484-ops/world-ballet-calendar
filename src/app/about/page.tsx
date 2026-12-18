import type { Metadata } from 'next'
import Link from 'next/link'
import LegalPage, { LegalSection } from '@/components/legal/LegalPage'
import { EDITOR, SITE_NAME } from '@/lib/site'
import { FRESH_DAYS, STALE_DAYS } from '@/lib/freshness'

export const metadata: Metadata = {
  title: 'About',
  description:
    'Who makes première, how the houses are chosen, and how every run is checked against the house’s own listing — with the date we last did.',
  openGraph: { title: 'About — première', description: 'Who makes première and how every date is checked.' },
}

export const revalidate = 3600

/**
 * About — who is behind the curation and how the data is kept honest.
 * The editor's paragraphs are a DRAFT (2026-12-18) for the owner to rewrite in
 * their own voice; the "how we check" section describes what the code does
 * (src/lib/freshness.ts, migration 014) and must change only with it.
 */
export default function AboutPage() {
  return (
    <LegalPage
      eyebrow="About"
      title="Chosen by a dancer"
      lede={`${SITE_NAME} is a small, independent guide to the world’s great ballet and opera stages — the seasons worth crossing a border for, and the trip around them.`}
      updated="18 December 2026"
    >
      <LegalSection title="Who makes it">
        <p>
          <strong>{EDITOR.name}</strong> — {EDITOR.role.toLowerCase()}. {EDITOR.line}
        </p>
        <p>
          A life in ballet means knowing the stages from the wings: which houses keep a great repertory, which
          productions are worth the journey, and how a season is really announced. {SITE_NAME} puts that knowledge
          where a traveller can use it — a short list of houses, chosen rather than scraped, with everything needed to
          go.
        </p>
      </LegalSection>

      <LegalSection title="How the houses are chosen">
        <p>
          We follow a deliberately small number of companies and theatres — the ones whose seasons a ballet or opera
          lover would plan a journey around — and add more only when we can keep their dates as accurate as the rest.
        </p>
      </LegalSection>

      <LegalSection title="How every date is checked">
        <p>
          Each run comes from the house&rsquo;s own published season. At every season refresh we compare what we
          list with the house&rsquo;s official listing, and every run carries the day we last did: &ldquo;Checked against the
          official site&rdquo;, with a link to that listing.
        </p>
        <p>
          A run checked within {FRESH_DAYS} days is shown as it is. Between {FRESH_DAYS} and {STALE_DAYS} days we ask
          you to reconfirm with the house. A run we have not been able to check for {STALE_DAYS} days is taken off our
          lists until we can — an empty slot is better than a date that may have moved.
        </p>
        <p>
          Nothing reaches the site without a person approving it, and a run is never shown as a show every night: the
          individual nights appear only once the house publishes them. If something looks wrong,{' '}
          <Link href="/contact" className="text-gold-deep hover:text-gold underline underline-offset-4">
            tell us
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection title="How the site is paid for">
        <p>
          Tickets always link to the house&rsquo;s own box office. Some travel links — hotels, trains, tours — are
          affiliate links: if you book, we may earn a commission at no cost to you. It never decides what we list.{' '}
          <Link href="/disclosure" className="text-gold-deep hover:text-gold underline underline-offset-4">
            How we earn
          </Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
  )
}
