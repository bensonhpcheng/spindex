import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'
import { ReaderError, loadReader, readFrame, readPhoto } from '../lib/barcodeReader'
import { useHoldUpdate } from '../lib/updateHold'

interface BarcodeScannerProps {
  onCode: (digits: string) => void
  onClose: () => void
  /** ADR-057: stay open and report each new barcode, for scanning a stack. */
  keepOpen?: boolean
  /** What to say about the last one, when staying open. */
  status?: string | null
}

type Problem = 'denied' | 'no-camera' | 'reader'

const PROBLEMS: Record<Problem, string> = {
  denied:
    'Spindex isn’t allowed to use the camera. Allow it in your browser’s settings for this site, or take a photo of the barcode instead.',
  'no-camera': 'No camera is available here. You can use a photo of the barcode instead.',
  reader: 'The barcode reader didn’t start. Check your connection, then try again.',
}

/** A frame can fail on its own; this many in a row means reading doesn't work here. */
const MAX_BAD_FRAMES = 10

/** ADR-054: full-screen camera that closes itself on the first barcode it reads twice. */
export default function BarcodeScanner({
  onCode,
  onClose,
  keepOpen = false,
  status = null,
}: BarcodeScannerProps) {
  const video = useRef<HTMLVideoElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  /** Why the reader failed, small, so a screenshot tells us. */
  const [detail, setDetail] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useHoldUpdate()
  const [note, setNote] = useState<string | null>(null)
  // The camera starts once; the latest callbacks are read when a code is found.
  const callbacks = useRef({ onCode, onClose })
  callbacks.current = { onCode, onClose }

  useEffect(() => {
    let live = true
    let stream: MediaStream | null = null
    dialog.current?.focus()
    const release = () => stream?.getTracks().forEach((t) => t.stop())
    // Starts while the camera does; the failure is handled below.
    const reader = loadReader()
    reader.catch(() => undefined)

    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return setProblem('no-camera')
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } },
        })
      } catch (err) {
        if (live) setProblem((err as Error).name === 'NotAllowedError' ? 'denied' : 'no-camera')
        return
      }
      // Closed while the permission question was up: let go of the camera.
      if (!live) return stream.getTracks().forEach((t) => t.stop())
      const el = video.current!
      el.srcObject = stream
      await el.play().catch(() => undefined)

      try {
        await reader
        let bad = 0
        let last: string | null = null
        let sent: string | null = null
        while (live) {
          let code: string | null = null
          try {
            code = await readFrame(el)
            bad = 0
          } catch (err) {
            if (++bad >= MAX_BAD_FRAMES) throw err
          }
          if (!live) return
          // The same number twice running: one blurred frame can't pick the wrong album.
          if (code && code === last && code !== sent) {
            callbacks.current.onCode(code)
            if (!keepOpen) return
            sent = code
          }
          if (code) last = code
          await new Promise((r) => setTimeout(r, 150))
        }
      } catch (err) {
        if (!live) return
        release()
        setDetail((err as Error).message)
        setProblem('reader')
      }
    })()

    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && callbacks.current.onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      live = false
      release()
      window.removeEventListener('keydown', onKey)
    }
  }, [keepOpen, attempt])

  function retry() {
    setProblem(null)
    setDetail(null)
    setNote(null)
    setAttempt((n) => n + 1)
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return
    setNote('Reading the photo…')
    try {
      const code = await readPhoto(file)
      if (code) {
        setNote(null)
        return onCode(code)
      }
      setNote('No barcode found in that photo. Try closer, straight on and in good light.')
    } catch (err) {
      if (err instanceof ReaderError) return setNote(PROBLEMS.reader)
      setNote('That photo could not be read. Try another, or type the number in.')
    }
  }

  // A portal: the form's own layout must not clip or stack over the camera.
  return createPortal(
    <div
      className="scanner"
      role="dialog"
      aria-modal="true"
      aria-label="Scan a barcode"
      tabIndex={-1}
      ref={dialog}
    >
      {!problem && (
        <>
          <video ref={video} playsInline muted autoPlay />
          <div className="scanner-frame" aria-hidden="true" />
        </>
      )}
      <div className="scanner-panel">
        <p role="status">
          {problem
            ? PROBLEMS[problem]
            : (status ?? 'Fit the barcode in the frame, about 15–20 cm (6–8 in) away.')}
        </p>
        {problem && detail && <p className="scanner-detail">{detail}</p>}
        {note && <p role="status">{note}</p>}
        <div className="scanner-actions">
          {problem === 'reader' && (
            <button type="button" className="btn btn-primary" onClick={retry}>
              Try again
            </button>
          )}
          <label className="btn file-btn">
            Use a photo
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                void onPhoto(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          <button type="button" className="btn" onClick={onClose}>
            <Icon name="close" /> {keepOpen ? 'Done' : 'Close'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
