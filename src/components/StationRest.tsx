import { useEffect, useState } from 'react'
import type { CollectionRecord } from '../lib/records'
import { recordOfTheDay } from '../lib/shelf'
import Sleeve from './Sleeve'

const REST_AFTER_MS = 5 * 60_000

/**
 * ADR-073: nobody has touched the station for a while. Nearly black, with one
 * small cover that moves every minute: easy on the battery, and nothing stays
 * in one place long enough to burn into the screen. The first tap only wakes it.
 */
export default function StationRest({ records }: { records: CollectionRecord[] }) {
  const [resting, setResting] = useState(false)
  const [spot, setSpot] = useState({ x: 50, y: 50 })

  useEffect(() => {
    if (resting) {
      const move = () => setSpot({ x: 5 + Math.random() * 60, y: 5 + Math.random() * 45 })
      move()
      const timer = setInterval(move, 60_000)
      return () => clearInterval(timer)
    }
    let timer = setTimeout(() => setResting(true), REST_AFTER_MS)
    const touched = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setResting(true), REST_AFTER_MS)
    }
    const events = ['pointerdown', 'keydown', 'scroll'] as const
    for (const e of events) window.addEventListener(e, touched, { passive: true })
    return () => {
      clearTimeout(timer)
      for (const e of events) window.removeEventListener(e, touched)
    }
  }, [resting])

  if (!resting) return null
  const record = recordOfTheDay(records)
  return (
    <button type="button" className="station-rest" onClick={() => setResting(false)}>
      <span className="station-rest-spot" style={{ left: `${spot.x}%`, top: `${spot.y}%` }}>
        {record && (
          <Sleeve
            artist={record.artist}
            title={record.title}
            coverUrl={record.coverUrl}
            size="sm"
          />
        )}
        <span>Tap to choose a record</span>
      </span>
    </button>
  )
}
