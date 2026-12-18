'use client'

/** Third-party scripts that wait for consent: today only Travelpayouts Drive. */
import Script from 'next/script'
import { useConsent } from './useConsent'

export default function ConsentScripts({ tpDriveSrc }: { tpDriveSrc: string | null }) {
  const consent = useConsent()
  if (consent !== 'all' || !tpDriveSrc) return null
  return <Script src={tpDriveSrc} strategy="afterInteractive" data-cmp-ab="2" />
}
