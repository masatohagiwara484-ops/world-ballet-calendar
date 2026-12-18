/**
 * Consent — the visitor's choice about third parties that may set their own
 * cookies or identifiers. Client-safe; kept in this browser only.
 *
 *   'all'        Travelpayouts' site script and Google Maps may load.
 *   'essential'  neither loads: maps fall back to the key-less open map, and
 *                partner links still work (attribution then rests on the link).
 *   null         not asked yet — treated as 'essential' until answered.
 *
 * Vercel Web Analytics is cookieless and collects no personal data, so it does
 * not wait for consent. Nothing here is sent to us.
 */
export type Consent = 'all' | 'essential'

const KEY = 'premiere:consent'
export const CONSENT_EVENT = 'premiere:consent'
/** Fired to reopen the banner from "Cookie settings". */
export const CONSENT_OPEN_EVENT = 'premiere:consent-open'

export function readConsent(): Consent | null {
  try {
    const v = window.localStorage.getItem(KEY)
    return v === 'all' || v === 'essential' ? v : null
  } catch {
    return null
  }
}

export function saveConsent(c: Consent): void {
  const before = readConsent()
  try {
    window.localStorage.setItem(KEY, c)
  } catch {
    /* private mode: the choice lasts this page view */
  }
  window.dispatchEvent(new CustomEvent<Consent>(CONSENT_EVENT, { detail: c }))
  // Withdrawing consent: a script that already ran cannot be unloaded, so
  // start the page afresh without it.
  if (before === 'all' && c === 'essential') window.location.reload()
}
