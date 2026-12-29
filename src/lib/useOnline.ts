import { useEffect, useState } from 'react'

/** navigator.onLine plus its events. Fires within a second of losing the connection (T-05). */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    // A Home Screen app can sleep through both events; look again when it wakes.
    const look = () => setOnline(navigator.onLine)
    document.addEventListener('visibilitychange', look)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      document.removeEventListener('visibilitychange', look)
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  return online
}
