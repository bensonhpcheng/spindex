import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import DownloadRecords from './DownloadRecords'
import { useAuth } from '../lib/AuthContext'
import { useRecords } from '../lib/recordsStore'
import { useHoldUpdate } from '../lib/updateHold'

/** ADR-066: Settings → delete everything this person has in Spindex. */
export default function DeleteAccount() {
  const { user, joined, deleteMyAccount } = useAuth()
  const { records } = useRecords()
  const navigate = useNavigate()
  const [step, setStep] = useState<'closed' | 'asking' | 'busy'>('closed')
  const [problem, setProblem] = useState<string | null>(null)
  useHoldUpdate(step !== 'closed')

  if (!user) return null

  async function go() {
    setStep('busy')
    setProblem(null)
    const failed = await deleteMyAccount()
    if (failed) {
      setProblem(failed)
      setStep('asking')
    } else {
      navigate('/', { replace: true })
    }
  }

  return (
    <div className="settings-card">
      <h3>Delete my account</h3>
      {step === 'closed' ? (
        <>
          <p className="muted">Removes your shelf and everything Spindex keeps about you.</p>
          <button
            type="button"
            className="btn btn-ghost btn-danger"
            onClick={() => setStep('asking')}
          >
            Delete my account…
          </button>
        </>
      ) : (
        <div role="alertdialog" aria-label="Delete my account">
          <p>
            {joined
              ? 'This deletes your own shelf, your Spotify summary and your login. The shared shelf stays with its owner, including records marked as yours.'
              : `This deletes ${records.length === 1 ? 'your 1 record' : `all ${records.length} records`}, your wantlist, play history, Spotify summary and login, on every device. Anyone you share this shelf with loses it too.`}{' '}
            <strong>It can&rsquo;t be undone.</strong>
          </p>
          {!joined && <DownloadRecords />}
          <div className="form-actions">
            <button
              type="button"
              className="btn"
              disabled={step === 'busy'}
              onClick={() => {
                setStep('closed')
                setProblem(null)
              }}
            >
              Keep my account
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-danger"
              disabled={step === 'busy'}
              onClick={() => void go()}
            >
              {step === 'busy' ? 'Deleting…' : 'Delete everything'}
            </button>
          </div>
          {problem && (
            <p className="field-error" role="alert">
              {problem}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
