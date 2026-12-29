import { useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import {
  LEAVING_MS,
  googleProblem,
  googleUrl,
  prefersRedirect,
  takeGoogleReturn,
} from './googleRedirect'
import { useHoldUpdate } from './updateHold'

export type SyncStep =
  | { kind: 'idle' }
  /** `hold` while leaving for Google. A pop-up may never answer, so it doesn't hold the button. */
  | { kind: 'busy'; text: string; hold?: boolean }
  /** That Google account already has a shelf: ask before switching to it. */
  | { kind: 'exists' }
  | { kind: 'done'; text: string }
  | { kind: 'problem'; text: string }

/**
 * Sync with Google, from the button to the result (ADR-060). Settings and the
 * welcome screen both use it; `action` is which of them Google returns to.
 */
export function useGoogleSync(action: 'link' | 'welcome') {
  const { user, linkGoogle, switchToExisting, error } = useAuth()
  const [step, setStep] = useState<SyncStep>({ kind: 'idle' })
  useHoldUpdate(step.kind === 'busy' || step.kind === 'exists')
  const redirect = prefersRedirect()

  async function link(idToken?: string) {
    setStep({
      kind: 'busy',
      text: idToken ? 'Finishing up…' : 'Waiting for Google…',
      hold: Boolean(idToken),
    })
    const result = await linkGoogle(idToken)
    setStep(
      result === 'linked'
        ? { kind: 'done', text: 'This device now syncs.' }
        : result === 'exists'
          ? { kind: 'exists' }
          : { kind: 'problem', text: '' },
    )
  }

  // Back from Google (ADR-060): carry on where the button left off.
  const linkRef = useRef(link)
  linkRef.current = link
  const waiting = user?.isAnonymous === true
  useEffect(() => {
    if (!waiting) return
    const back = takeGoogleReturn(action)
    if (!back) return
    if ('idToken' in back) void linkRef.current(back.idToken)
    else setStep({ kind: 'problem', text: googleProblem[back.problem] })
  }, [waiting, action])

  async function start() {
    if (!redirect) return link()
    setStep({ kind: 'busy', text: 'Opening Google…', hold: true })
    try {
      window.location.assign(await googleUrl({ action }))
      setTimeout(
        () => setStep((s) => (s.kind === 'busy' && s.hold ? { kind: 'idle' } : s)),
        LEAVING_MS,
      )
    } catch {
      setStep({ kind: 'problem', text: googleProblem.start })
    }
  }

  async function load() {
    setStep({ kind: 'busy', text: 'Loading your shelf…' })
    const moved = await switchToExisting()
    setStep(
      moved === 'failed'
        ? { kind: 'problem', text: 'Could not switch shelves. Please try again.' }
        : {
            kind: 'done',
            text:
              moved > 0
                ? `Switched. ${moved} ${moved === 1 ? 'record' : 'records'} from this device were added.`
                : 'Switched to your synced shelf.',
          },
    )
  }

  return {
    step,
    redirect,
    held: step.kind === 'busy' && step.hold === true,
    problem:
      step.kind === 'problem'
        ? step.text || error || 'Google sign-in failed. Please try again.'
        : null,
    start,
    popup: () => link(),
    load,
    reset: () => setStep({ kind: 'idle' }),
  }
}
