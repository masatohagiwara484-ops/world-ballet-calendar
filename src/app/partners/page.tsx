import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { tripBundle, type BundleKey } from '@/lib/affiliate'

export const metadata: Metadata = {
  title: 'Travel partners',
  description:
    'How première books the trip around a performance: tickets from the house itself, and for the stay, the journey and the city, a small choice of sites — opened on your dates wherever they allow it.',
  openGraph: {
    title: 'Travel partners — première',
    description: 'Tickets from the house. Hotels, flights, trains and the city from a few sites we chose — on your dates.',
  },
}

/** Our own words for each step of the journey (the order is the itinerary's). */
const STEP_COPY: Record<BundleKey, { title: string; body: string }> = {
  hotels: {
    title: 'A room near the house',
    body: 'Searched around the venue and dated to the night you are going — the evening should not end with a long ride home.',
  },
  experiences: {
    title: 'The day around the evening',
    body: 'Tours and tickets in the city, for the hours before the curtain.',
  },
  flights: {
    title: 'Getting to the city',
    body: 'Dated to the trip whenever the site lets us carry the dates across.',
  },
  trains: {
    title: 'Between the houses',
    body: 'Rail is often the better way from one opera city to the next. Where we know the route, the link opens on it.',
  },
  transfers: {
    title: 'From the airport',
    body: 'A fixed-price driver at arrivals, so the first evening is not spent in a taxi queue.',
  },
  attractions: {
    title: 'Museums and sights',
    body: 'The city’s collections and landmarks, without the ticket line.',
  },
  esim: {
    title: 'Connected on arrival',
    body: 'A data plan for the country, installed before you leave — tickets on your phone at the door.',
  },
}

export default function PartnersPage() {
  // The registry decides who is offered for each step; a neutral context gives
  // the names and our notes (no dates, so nothing on this page links out).
  const steps = tripBundle({ city: 'Paris', country: 'France', placement: 'partners-page' })

  return (
    <main className="min-h-screen pt-24 md:pt-28 pb-24 px-4 md:px-8">
      <div className="max-w-5xl mx-auto">
        <header className="pb-8 border-b border-ivory">
          <p className="eyebrow">Travel partners</p>
          <h1 className="mt-2 font-serif text-5xl md:text-7xl leading-[1]">The trip around the performance</h1>
          <p className="mt-4 font-serif italic text-xl md:text-2xl text-ivory/80 max-w-3xl">
            Tickets always come from the house itself. For everything else — the stay, the journey, the city — we offer a
            small choice of sites, opened on your dates wherever they allow it.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/trip-planner"
              className="h-11 px-5 inline-flex items-center gap-2 rounded-full bg-ivory text-stage text-sm font-semibold hover:bg-gold transition-colors"
            >
              Plan a trip <ArrowRight size={15} aria-hidden />
            </Link>
            <Link
              href="/cities"
              className="h-11 px-5 inline-flex items-center rounded-full border border-ivory text-sm font-semibold hover:bg-ivory hover:text-stage transition-colors"
            >
              Browse the cities
            </Link>
          </div>
        </header>

        {/* The itinerary, step by step */}
        <ol className="mt-2">
          {steps.map((s, i) => {
            const copy = STEP_COPY[s.key]
            return (
              <li key={s.key} className="grid md:grid-cols-[64px_1fr_1.1fr] gap-x-6 gap-y-3 py-8 border-b border-[rgba(25,23,20,0.16)]">
                <p className="font-serif text-3xl text-ivory/40 leading-none" aria-hidden>
                  {String(i + 1).padStart(2, '0')}
                </p>
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">{s.label}</p>
                  <h2 className="mt-1 font-serif text-3xl leading-tight">{copy.title}</h2>
                  <p className="mt-2 text-[15px] text-ivory/80 max-w-md">{copy.body}</p>
                </div>
                <ul className="md:pt-6 space-y-2">
                  {s.options.map((o) => (
                    <li key={o.id} className="flex items-baseline justify-between gap-4 border-t border-[rgba(25,23,20,0.12)] pt-2 first:border-0 first:pt-0">
                      <span className="font-serif text-xl">{o.name}</span>
                      <span className="text-sm text-ivory/70 text-right">{o.note}</span>
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ol>

        {/* Where the links appear */}
        <section aria-labelledby="where" className="mt-14 grid md:grid-cols-3 gap-8">
          <h2 id="where" className="font-serif text-3xl leading-tight md:col-span-3">
            Where you will find them
          </h2>
          {[
            ['On every performance', 'Beside the seats: a room for the night you are going, and the way there.', '/calendar'],
            ['In every city', 'Choose your dates on a city page — what’s on and every link follow your stay.', '/cities'],
            ['On every trip card', 'Flight in, a hotel per stay, the train between — in the order you will book them.', '/trip-planner'],
          ].map(([t, b, href]) => (
            <Link key={t} href={href} className="block border-t border-ivory pt-4 group">
              <p className="font-serif text-2xl group-hover:text-gold transition-colors">{t}</p>
              <p className="mt-1 text-[15px] text-ivory/75">{b}</p>
            </Link>
          ))}
        </section>

        {/* Disclosure */}
        <section aria-labelledby="independence" className="mt-14 border-t border-ivory pt-6 max-w-3xl">
          <h2 id="independence" className="eyebrow">
            A note on independence
          </h2>
          <p className="mt-2 text-[15px] text-ivory/80">
            première may earn a referral fee when you book through these links, at no extra cost to you. It keeps the
            calendar free and independent. It never decides what we list: performances are chosen and checked with the
            house first, and only then do we look for the trip around them.{' '}
            <Link href="/disclosure" className="underline underline-offset-4 hover:text-gold">
              Full disclosure
            </Link>
          </p>
        </section>
      </div>
    </main>
  )
}
