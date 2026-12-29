import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { googleProblem, inAppBrowser, prefersRedirect } from '../lib/googleRedirect'
import { addByCodeUrl } from '../lib/links'
import { useGoogleSync } from '../lib/useGoogleSync'
import BarcodeScanner from './BarcodeScanner'
import Icon from './Icon'
import Sleeve from './Sleeve'

const SKIP = 'spindex.welcome.skipped'
type Skippable = 'install' | 'signin'

function skipped(): Skippable[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SKIP) ?? '[]')
    return Array.isArray(v) ? (v as Skippable[]) : []
  } catch {
    return []
  }
}

const installed = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true ||
  window.matchMedia?.('(display-mode: standalone)').matches === true

/**
 * ADR-062: the welcome, one step on screen at a time, in large type, for someone
 * who was sent a link and has never set up a web app. On iPhone and iPad the
 * Home Screen comes first: that app keeps its own login, so signing in in
 * Safari beforehand would have to be done again.
 */
export default function EmptyShelf() {
  const { user } = useAuth()
  const [skips, setSkips] = useState(skipped)
  const signedOut = user?.isAnonymous === true
  const canInstall = prefersRedirect() && !installed()

  function skip(what: Skippable) {
    const next = [...skips, what]
    localStorage.setItem(SKIP, JSON.stringify(next))
    setSkips(next)
  }

  const steps: ('install' | 'signin' | 'first')[] = [
    ...(canInstall ? (['install'] as const) : []),
    'signin',
    'first',
  ]
  const step =
    signedOut && canInstall && !skips.includes('install')
      ? 'install'
      : signedOut && !skips.includes('signin')
        ? 'signin'
        : 'first'

  return (
    <section className="empty welcome">
      <p className="eyebrow">
        Step {steps.indexOf(step) + 1} of {steps.length}
      </p>
      {signedOut && inAppBrowser() ? (
        <>
          <h2>Open this in Safari or Chrome</h2>
          <p>{googleProblem.inApp}</p>
        </>
      ) : step === 'install' ? (
        <Install onSkip={() => skip('install')} />
      ) : step === 'signin' ? (
        <SignIn onSkip={() => skip('signin')} />
      ) : (
        <FirstRecord />
      )}
    </section>
  )
}

function Install({ onSkip }: { onSkip: () => void }) {
  return (
    <>
      <h2>Put Spindex on your Home Screen</h2>
      <p>Then it opens with one tap, like any other app.</p>
      <ol className="welcome-steps">
        <li>
          <span>
            Tap the <strong>Share</strong> button <Icon name="share" size={24} />
            <small>
              A square with an arrow pointing up, at the bottom of the screen on an iPhone or the
              top on an iPad. Can&rsquo;t see it? Tap the three dots (•••) next to the web address
              first.
            </small>
          </span>
        </li>
        <li>
          <span>
            Scroll down and tap <strong>Add to Home Screen</strong>{' '}
            <Icon name="addsquare" size={24} />
          </span>
        </li>
        <li>
          <span>
            Tap <strong>Add</strong>
          </span>
        </li>
        <li>
          <span>
            Close this page and open <strong>Spindex</strong> from your Home Screen
          </span>
        </li>
      </ol>
      <button type="button" className="btn" onClick={onSkip}>
        Skip this step
      </button>
    </>
  )
}

function SignIn({ onSkip }: { onSkip: () => void }) {
  const { step, redirect, held, problem, start, popup, load, reset } = useGoogleSync('welcome')
  if (step.kind === 'exists') {
    return (
      <>
        <h2>Welcome back</h2>
        <p>You already have a Spindex shelf. Open it on this device?</p>
        <button type="button" className="btn btn-primary btn-lg" onClick={() => void load()}>
          Open my shelf
        </button>
        <button type="button" className="btn" onClick={reset}>
          Use a different account
        </button>
      </>
    )
  }
  return (
    <>
      <h2>Sign in with Google</h2>
      <p>
        This makes your own private shelf and keeps it safe if you lose or change your device. It is
        free, and there is no new password to remember.
      </p>
      <button
        type="button"
        className="btn btn-primary btn-lg"
        disabled={held}
        onClick={() => void start()}
      >
        Sign in with Google
      </button>
      {step.kind === 'busy' && (
        <p className="sync-note" role="status">
          {step.text}
        </p>
      )}
      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
      {redirect && (problem || step.kind === 'busy') && (
        <button type="button" className="btn" onClick={() => void popup()}>
          Try another way
        </button>
      )}
      <button type="button" className="btn" onClick={onSkip}>
        Skip for now
      </button>
    </>
  )
}

function FirstRecord() {
  const navigate = useNavigate()
  const [scanning, setScanning] = useState(false)
  return (
    <>
      <div className="empty-stack" aria-hidden="true">
        <Sleeve artist="Your" title="first record" disc size="md" />
        <Sleeve artist="Your" title="second record" size="md" />
        <Sleeve artist="Your" title="third record" size="md" />
      </div>
      <h2>Add your first record</h2>
      <p>Pick one up and scan the barcode on the back. No barcode? Search for it by name.</p>
      <button type="button" className="btn btn-primary btn-lg" onClick={() => setScanning(true)}>
        <Icon name="barcode" size={24} /> Scan the barcode
      </button>
      <Link to="/record/new?mode=search" className="btn btn-lg">
        <Icon name="search" size={22} /> Search by name
      </Link>
      <details className="empty-alt">
        <summary>Other ways to start</summary>
        <p>
          <Link to="/record/new?mode=type">Type it in yourself</Link>
        </p>
        <p>
          <Link to="/import">Import a spreadsheet</Link>
        </p>
        <p>
          <Link to="/buy">Get buying suggestions from Spotify</Link>
        </p>
      </details>
      {scanning && (
        <BarcodeScanner
          onClose={() => setScanning(false)}
          onCode={(digits) => navigate(addByCodeUrl(digits))}
        />
      )}
    </>
  )
}
