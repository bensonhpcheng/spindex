import { useEffect } from 'react'

/** Keep the iPad awake while this screen is open (iPadOS 16.4+; ignored elsewhere). */
export function useWakeLock() {
  useEffect(() => {
    let live = true
    let lock: { release(): Promise<void> } | null = null
    const nav = navigator as Navigator & {
      wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> }
    }
    const request = () => {
      if (document.visibilityState !== 'visible' || !nav.wakeLock) return
      nav.wakeLock
        .request('screen')
        .then((l) => {
          // Left the screen before the answer came: let the iPad sleep again.
          if (!live) return void l.release().catch(() => undefined)
          lock = l
        })
        .catch(() => undefined)
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', request)
      void lock?.release().catch(() => undefined)
    }
  }, [])
}
