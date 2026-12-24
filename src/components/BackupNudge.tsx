import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useRecords } from '../lib/recordsStore'

/** Shown once a few records exist; "Later" hides it for a week. */
export const NUDGE_AFTER = 3
const SNOOZE_KEY = 'spindex.backupNudgeSnoozedUntil'
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

function snoozedUntil(): number {
  const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SNOOZE_KEY) : null
  return raw ? Number(raw) || 0 : 0
}

/**
 * ADR-042's silent account lives only in this browser's storage. If that
 * storage is cleared (or Safari erases it after 7 days unused in a tab), the
 * collection can't be reached again. Backing up with Google is the only way
 * back, so it shouldn't live only in Settings.
 */
export default function BackupNudge() {
  const { user } = useAuth()
  const { records } = useRecords()
  const { pathname } = useLocation()
  const [hiddenUntil, setHiddenUntil] = useState(snoozedUntil)

  if (!user?.isAnonymous || records.length < NUDGE_AFTER) return null
  if (pathname === '/members' || Date.now() < hiddenUntil) return null

  function later() {
    const until = Date.now() + WEEK_MS
    localStorage.setItem(SNOOZE_KEY, String(until))
    setHiddenUntil(until)
  }

  return (
    <p className="status-banner status-nudge" role="status">
      <span>
        Your {records.length} records are only on this device. Sync with Google to see them on your
        other devices and keep them safe.
      </span>
      <Link to="/members" className="banner-action">
        Sync
      </Link>
      <button type="button" className="linklike banner-action" onClick={later}>
        Later
      </button>
    </p>
  )
}
