import { useEffect, useMemo, useRef, useState } from 'react'
import { findTarget, isCertain, knownPick, planUpdate, readFully } from '../lib/enrich'
import { useAuth } from '../lib/AuthContext'
import { myMemberId } from '../lib/me'
import type { CollectionRecord } from '../lib/records'
import { enrichRecord } from '../lib/recordsStore'
import type { Pressing } from '../lib/releaseLookup'
import type { Member } from '../lib/types'
import CopyPicker from './CopyPicker'
import PressingChooser, { PressingChoice } from './PressingChooser'
import UpdatePreview from './UpdatePreview'

/** ADR-072: one scanned record that is already on the shelf: fill in what its entry lacks. */
export default function UpdateCopy({
  code,
  list,
  records,
  members,
  onDone,
}: {
  /** What was scanned or typed. */
  code: string
  list: Pressing[]
  records: CollectionRecord[]
  members: Member[]
  onDone?: (id: string) => void
}) {
  const { user, accountId } = useAuth()
  const [copy, setCopy] = useState<string | undefined>()
  const [picked, setPicked] = useState<number | null>(null)
  const [found, setFound] = useState<Pressing[] | null>(null)
  const [replace, setReplace] = useState(false)
  const [state, setState] = useState<'idle' | 'saved'>('idle')
  const [choosing, setChoosing] = useState(false)
  const [unsure, setUnsure] = useState(false)

  const target = useMemo(
    () => findTarget(records, list, myMemberId(members, user?.uid, accountId) ?? undefined, copy),
    [records, list, members, user, accountId, copy],
  )
  const record = target.kind === 'copy' ? target.record : null
  const known = record ? knownPick(record, list) : -1
  const pick = picked ?? (known >= 0 ? known : null)

  const wanted = record !== null
  const different = target.kind === 'copy' && target.different
  // As it is when the lookup starts: saving shouldn't start it again.
  const current = useRef(record)
  current.current = record
  useEffect(() => {
    if (!wanted) return
    let live = true
    setFound(null)
    void readFully(list, pick, current.current ?? undefined).then((all) => {
      if (!live) return
      setFound(all)
      setReplace(isCertain(code, all) && !different)
    })
    return () => {
      live = false
    }
  }, [list, pick, wanted, code, different])

  if (target.kind === 'new' || !accountId) return null
  const plan = record && found ? planUpdate(record, found) : null
  const useful = plan && (plan.fills.length > 0 || (replace && plan.replaces.length > 0))

  function save() {
    if (!record || !plan) return
    enrichRecord(accountId!, record.id, {
      ...plan.fill,
      ...(replace ? plan.replace : {}),
    })
    setState('saved')
    onDone?.(record.id)
  }

  return (
    <div className="update-copy">
      <p className="small own-label">Update the one you have</p>
      {target.kind === 'which' && (
        <CopyPicker copies={target.copies} members={members} onPick={setCopy} />
      )}
      {record && list.length > 1 && (
        <PressingChoice list={list} pick={pick} unsure={unsure} onOpen={() => setChoosing(true)} />
      )}
      {choosing && record && (
        <PressingChooser
          list={list}
          entry={record}
          onPick={(n) => {
            setPicked(n)
            setUnsure(false)
            setState('idle')
            setChoosing(false)
          }}
          onUnsure={() => {
            setPicked(null)
            setUnsure(true)
            setChoosing(false)
          }}
          onClose={() => setChoosing(false)}
        />
      )}
      {different && state === 'idle' && (
        <p className="muted small">Your entry is for a different pressing.</p>
      )}
      {record &&
        (state === 'saved' ? (
          <p className="small" role="status">
            ✓ Updated.
          </p>
        ) : plan ? (
          <>
            <UpdatePreview record={record} plan={plan} replace={replace} onReplace={setReplace} />
            {plan.fills.length + plan.replaces.length > 0 && (
              <button type="button" className="btn" disabled={!useful} onClick={save}>
                Update my record
              </button>
            )}
          </>
        ) : (
          <p className="muted small">Checking for anything new…</p>
        ))}
    </div>
  )
}
