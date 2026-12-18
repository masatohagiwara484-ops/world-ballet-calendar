'use client'

import { CONSENT_OPEN_EVENT } from '@/lib/consent'

/** Footer link that reopens the cookie choices. */
export default function CookieSettingsLink({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}>
      Cookie settings
    </button>
  )
}
