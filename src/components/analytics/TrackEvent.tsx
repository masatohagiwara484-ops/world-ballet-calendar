'use client'

/** Sends one Vercel Analytics custom event when it mounts (e.g. "Trip planned"). */
import { useEffect } from 'react'
import { track } from '@vercel/analytics'

export default function TrackEvent({ name, props }: { name: string; props?: Record<string, string | number | boolean> }) {
  const key = JSON.stringify(props ?? {})
  useEffect(() => {
    track(name, props)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, key])
  return null
}
