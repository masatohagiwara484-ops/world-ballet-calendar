'use client'

import { useEffect, useState } from 'react'
import { CONSENT_EVENT, readConsent, type Consent } from '@/lib/consent'

/** The visitor's current consent; null until read (and until answered). */
export function useConsent(): Consent | null {
  const [consent, setConsent] = useState<Consent | null>(null)
  useEffect(() => {
    setConsent(readConsent())
    const on = (e: Event) => setConsent((e as CustomEvent<Consent>).detail)
    window.addEventListener(CONSENT_EVENT, on)
    return () => window.removeEventListener(CONSENT_EVENT, on)
  }, [])
  return consent
}
