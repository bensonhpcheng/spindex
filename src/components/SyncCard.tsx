import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../lib/AuthContext'
import {
  LEAVING_MS,
  googleProblem,
  googleUrl,
  inAppBrowser,
  prefersRedirect,
  takeGoogleReturn,
} from '../lib/googleRedirect'

type Step =
  | { kind: 'idle' }
  /** `hold` while leaving for Google. A pop-up may never answer, so it doesn't hold the button. */
  | { kind: 'busy'; text: string; hold?: boolean }
  /** That Google account already has a shelf: ask before switching to it. */
  | { kind: 'exists' }
  | { kind: 'done'; text: string }
  | { kind: 'problem'; text: string }

/** Settings → Sync & backup. Every step and failure is said here, next to the button. */
export default function SyncCard() {
  const { user, linkGoogle, switchToExisting, signOut, error } = useAuth()
  const [step, setStep] = useState<Step>({ kind: 'idle' })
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
    const back = takeGoogleReturn('link')
    if (!back) return
    if ('idToken' in back) void linkRef.current(back.idToken)
    else setStep({ kind: 'problem', text: googleProblem[back.problem] })
  }, [waiting])

  async function start() {
    if (!redirect) return link()
    setStep({ kind: 'busy', text: 'Opening Google…', hold: true })
    try {
      window.location.assign(await googleUrl({ action: 'link' }))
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

  return (
    <div className="settings-card">
      <h3>Sync &amp; backup</h3>
      {step.kind === 'exists' ? (
        <div role="alert">
          <p className="sync-state">
            <span className="status-dot status-dot-warn" aria-hidden="true" /> One more tap
          </p>
          <p>
            This Google account already has a Spindex shelf. Load it on this device? Records added
            here so far are copied into it.
          </p>
          <div className="form-actions">
            <button type="button" className="btn btn-primary" onClick={() => void load()}>
              Load my shelf
            </button>
            <button type="button" className="btn" onClick={() => setStep({ kind: 'idle' })}>
              Not now
            </button>
          </div>
        </div>
      ) : user?.isAnonymous ? (
        <>
          <p className="sync-state">
            <span className="status-dot status-dot-warn" aria-hidden="true" /> This device only
          </p>
          <p className="muted">
            Connect a Google account to see the same collection on your phone, computer and the
            record-station iPad, and to keep it if this browser&rsquo;s data is cleared. Do this on
            every device, with the same Google account.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={step.kind === 'busy' && step.hold}
            onClick={() => void start()}
          >
            Sync with Google
          </button>
          {inAppBrowser() && <p className="field-error">{googleProblem.inApp}</p>}
          {redirect && !inAppBrowser() && (
            <p className="muted small">
              Google opens on a full page, then brings you back here. Stuck there?{' '}
              <button type="button" className="linklike" onClick={() => void link()}>
                Use a pop-up instead
              </button>
            </p>
          )}
        </>
      ) : (
        <>
          <p className="sync-state">
            <span className="status-dot" aria-hidden="true" /> Synced
            {user?.email ? ` as ${user.email}` : ''}
          </p>
          <p className="muted">
            On another device, open Spindex, go to Settings and choose Sync with Google with the
            same account.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setStep({ kind: 'idle' })
              void signOut()
            }}
          >
            Sign out of this device
          </button>
        </>
      )}
      {(step.kind === 'busy' || step.kind === 'done') && (
        <p className="sync-note" role="status">
          {step.text}
        </p>
      )}
      {step.kind === 'problem' && (
        <p className="field-error" role="alert">
          {step.text || error || 'Google sign-in failed. Please try again.'}
        </p>
      )}
    </div>
  )
}
