import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { addRecord, enrichRecord, setTracks, useRecords } from '../lib/recordsStore'
import { completePressing, firstYear, searchPressings } from '../lib/discogs'
import { findTarget, isCertain, knownPick, planUpdate, readFully } from '../lib/enrich'
import type { Target } from '../lib/enrich'
import { imageLoads } from '../lib/covers'
import { myMemberId } from '../lib/me'
import { FORMAT_LABELS, OFFERED_FORMATS, validateRecord } from '../lib/records'
import type { CollectionRecord, Format } from '../lib/records'
import { pressingLine, readCode } from '../lib/releaseLookup'
import { MAX_CHOICES, MAX_STACK, loadStack, saveStack } from '../lib/stack'
import type { StackItem } from '../lib/stack'
import { inCommon } from '../lib/pressingFacts'
import { findTracklist, tracksForRelease } from '../lib/tracklist'
import { useOnline } from '../lib/useOnline'
import { fulfilled } from '../lib/wants'
import { removeWant, useWants } from '../lib/wantsStore'
import type { Member } from '../lib/types'
import BarcodeScanner from '../components/BarcodeScanner'
import CopyPicker from '../components/CopyPicker'
import PressingChooser, { PressingChoice } from '../components/PressingChooser'
import DiscogsCredit from '../components/DiscogsCredit'
import Icon from '../components/Icon'
import Sleeve from '../components/Sleeve'
import UpdatePreview from '../components/UpdatePreview'
import { useHoldUpdate } from '../lib/updateHold'

const count = (n: number) => `${n} ${n === 1 ? 'record' : 'records'}`

/** The shelf's copy of a scanned record, or that it's a new one. */
const targetOf = (records: readonly CollectionRecord[], i: StackItem, owner: string): Target =>
  i.asNew
    ? { kind: 'new', other: null }
    : findTarget(records, i.picked ? [i.list[i.pick]] : i.list, owner, i.copy)

/** Several pressings, and nobody has said which. */
const needsPick = (i: StackItem) =>
  i.state === 'found' && i.list.length > 1 && !i.picked && !i.unsure

const planOf = (i: StackItem, target: Target | null) =>
  target?.kind === 'copy' && i.known ? planUpdate(target.record, i.known) : null

/** ADR-075: the pile in order of what it needs from you. */
const GROUPS = {
  waiting: 'Looking up',
  choose: 'Which one is it?',
  update: 'Updates to records you have',
  add: 'New to your shelf',
  missing: 'Not found',
  same: 'Already complete',
} as const
type Group = keyof typeof GROUPS

function groupOf(i: StackItem, target: Target | null): Group {
  if (i.state === 'waiting') return 'waiting'
  if (i.state !== 'found') return 'missing'
  if (needsPick(i) || target?.kind === 'which') return 'choose'
  if (target?.kind !== 'copy') return 'add'
  const plan = planOf(i, target)
  return plan && !plan.fills.length && !plan.replaces.length ? 'same' : 'update'
}

/** ADR-057, 072: scan record after record, check the list once, then add and update together. */
export default function Stack() {
  const navigate = useNavigate()
  const { user, accountId } = useAuth()
  const { members } = useMembers(accountId)
  const { records, loading } = useRecords()
  const { wants } = useWants(accountId)
  const online = useOnline()
  const [items, setItems] = useState<StackItem[]>(loadStack)
  const [scanning, setScanning] = useState(false)
  /** The record whose pressing is being picked; `run` carries on with the next one. */
  const [choosing, setChoosing] = useState<{ code: string; run: number } | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [format, setFormat] = useState<Format>('vinyl')
  const [saving, setSaving] = useState<{ done: number; of: number } | null>(null)
  const [result, setResult] = useState<{ added: number; updated: number } | null>(null)
  useHoldUpdate(saving !== null)
  // The truth lives here so a scan, a lookup and a save can't overwrite each other.
  const pile = useRef(items)
  // A lookup or a save finishes long after it started: it needs the shelf as it is then.
  const shelf = useRef(records)
  shelf.current = records
  const owner = ownerId ?? myMemberId(members, user?.uid, accountId) ?? ''
  const ownerNow = useRef(owner)
  ownerNow.current = owner
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  // Leaving stops everything: the pile is saved, and a save still running in the
  // background could otherwise add a record the reopened page then adds again.
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  function change(fn: (items: StackItem[]) => StackItem[]) {
    if (!alive.current) return
    pile.current = fn(pile.current)
    saveStack(pile.current)
    setItems(pile.current)
  }
  const patch = (code: string, next: Partial<StackItem>) =>
    change((all) => all.map((i) => (i.code === code ? { ...i, ...next } : i)))

  /** ADR-072: reads everything about a record you have, and ticks it if that fills a blank. */
  async function compare(code: string): Promise<boolean> {
    const item = pile.current.find((i) => i.code === code)
    if (!item) return false
    const target = targetOf(shelf.current, item, ownerNow.current)
    if (target.kind !== 'copy') {
      patch(code, { known: undefined, include: target.kind === 'new' })
      return false
    }
    const at = item.picked ? item.pick : knownPick(target.record, item.list)
    const known = await readFully(item.list, at >= 0 ? at : null, target.record)
    const plan = planUpdate(target.record, known)
    const replace = !target.different && plan.replaces.length > 0 && isCertain(code, known)
    const useful = plan.fills.length > 0 || replace
    patch(code, {
      known,
      replace,
      ...(at >= 0 ? { pick: at, picked: true } : {}),
      // An entry for another pressing is left alone unless you say so.
      include: useful && !target.different,
    })
    return useful
  }

  /** You said which pressing or copy it is: look again with that. */
  function answer(code: string, next: Partial<StackItem>) {
    patch(code, { ...next, known: undefined, replace: false, include: false })
    queue.current = queue.current.then(() => compare(code)).catch(() => undefined)
  }

  function lookUp(code: string) {
    patch(code, { state: 'waiting' })
    // One at a time: both catalogs limit how fast they may be asked.
    queue.current = queue.current.then(async () => {
      if (!alive.current || !pile.current.some((i) => i.code === code)) return
      const parsed = readCode(code)
      if (!parsed) return patch(code, { state: 'none' })
      try {
        const { list } = await searchPressings(parsed, format)
        if (!list.length) {
          patch(code, { state: 'none', list: [] })
          return setStatus('Not listed. It’s in the pile so you can add it by hand. Next record…')
        }
        const base = { list: list.slice(0, MAX_CHOICES), pick: 0 }
        const target = findTarget(shelf.current, base.list, ownerNow.current)
        const many = list.length > 1 ? ` ${list.length} pressings: pick yours later.` : ''
        if (target.kind === 'new') {
          patch(code, { ...base, state: 'found', include: true })
          return setStatus(`✓ ${list[0].title}. New.${many} Next record…`)
        }
        patch(code, base)
        const useful = await compare(code)
        patch(code, { state: 'found' })
        setStatus(
          `✓ ${list[0].title}. You have it${useful ? '; there’s something to update' : ''}.${pile.current.some((i) => i.code === code && needsPick(i)) ? many : ''} Next record…`,
        )
      } catch {
        patch(code, { state: 'failed' })
        setStatus('That lookup failed. You can retry it from the list. Next record…')
      }
    })
  }

  function add(code: string) {
    if (pile.current.some((i) => i.code === code))
      return setStatus('Already in the pile. Next record…')
    if (pile.current.length >= MAX_STACK)
      return setStatus(`That’s ${MAX_STACK} records. Add these first, then carry on.`)
    setStatus('Got it, looking it up…')
    change((all) => [...all, { code, state: 'waiting', list: [], pick: 0, include: false }])
    lookUp(code)
  }

  // Scans still waiting when the page was left pick up where they stopped.
  const resumed = useRef(false)
  useEffect(() => {
    if (loading || resumed.current) return
    resumed.current = true
    for (const i of pile.current) if (i.state === 'waiting') lookUp(i.code)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  if (!accountId || loading) return null
  const ready = items.filter((i) => i.state === 'found' && i.include)
  const updates = ready.filter((i) => targetOf(records, i, owner).kind === 'copy').length
  const adds = ready.length - updates
  const action =
    [
      adds && `Add ${count(adds)}`,
      updates && `${adds ? 'update' : 'Update'} ${adds ? updates : count(updates)}`,
    ]
      .filter(Boolean)
      .join(', ') || 'Nothing to save'
  const waiting = items.filter((i) => i.state === 'waiting').length

  const toPick = items.filter(needsPick)
  const beingPicked = items.find((i) => i.code === choosing?.code)
  const pickedFrom = beingPicked && targetOf(records, beingPicked, owner)

  function chosen(next: Partial<StackItem>) {
    if (!choosing) return
    answer(choosing.code, next)
    const following = choosing.run ? pile.current.find(needsPick) : undefined
    setChoosing(following ? { code: following.code, run: choosing.run + 1 } : null)
  }

  async function save() {
    const todo = ready
    const tally = { added: 0, updated: 0 }
    setSaving({ done: 0, of: todo.length })
    for (const [n, item] of todo.entries()) {
      const target = targetOf(shelf.current, item, owner)
      if (target.kind !== 'new') {
        if (target.kind === 'copy' && item.known) {
          const plan = planUpdate(target.record, item.known)
          enrichRecord(accountId!, target.record.id, {
            ...plan.fill,
            ...(item.replace ? plan.replace : {}),
          })
          tally.updated++
          change((all) => all.filter((i) => i.code !== item.code))
        }
        if (!alive.current) return
        setSaving({ done: n + 1, of: todo.length })
        continue
      }
      // Not said which: only what they all share, never a guess at the pressing.
      const p =
        needsPick(item) || item.unsure
          ? inCommon(item.list)
          : await completePressing(item.list[item.pick])
      const [year, coverOk] = await Promise.all([
        firstYear(p),
        p.coverUrl ? imageLoads(p.coverUrl) : false,
      ])
      if (!alive.current) return
      const result = validateRecord({
        artist: p.artist.slice(0, 200),
        title: p.title.slice(0, 200),
        year: year ? String(year) : '',
        pressYear: p.pressYear ? String(p.pressYear) : '',
        ownerMemberId: owner,
        notes: '',
        // Without one, AutoCovers finds it later like any other record.
        coverUrl: coverOk ? p.coverUrl! : '',
        format: p.format ?? format,
        edition: p.edition,
        variant: p.variant ?? '',
      })
      if (!result.ok) {
        patch(item.code, { state: 'none' })
      } else {
        const extras = {
          label: p.label,
          catalogNo: p.catalogNo,
          discogsReleaseId: p.discogsId ? String(p.discogsId) : null,
          genres: p.genres,
        }
        const id = addRecord(accountId!, result.input, extras)
        tally.added++
        change((all) => all.filter((i) => i.code !== item.code))
        for (const w of fulfilled(wants, { ...result.input, ...extras }))
          removeWant(accountId!, w.id)
        const tracks = p.tracks?.length
          ? p.tracks
          : await (
              p.releaseId
                ? tracksForRelease(p.releaseId)
                : findTracklist(p.artist, p.title, p.format ?? format)
            ).catch(() => null)
        if (tracks) setTracks(accountId!, id, tracks)
      }
      setSaving({ done: n + 1, of: todo.length })
    }
    if (!alive.current) return
    setSaving(null)
    if (pile.current.length === 0 && !tally.updated) navigate('/collection')
    else setResult(tally)
  }

  return (
    <section className="stack-page">
      <Link to="/add" className="back-link">
        <Icon name="back" /> Other ways to add
      </Link>
      <h2>Scan a stack</h2>
      <p className="lede">
        Scan one after another. New records are added; ones you have get their missing details
        filled in. Check the list first: nothing is saved until you say so.
      </p>

      <div className="stack-options">
        <button
          type="button"
          className="btn btn-primary btn-lg"
          disabled={!online || saving !== null}
          onClick={() => {
            setStatus(null)
            setResult(null)
            setScanning(true)
          }}
        >
          <Icon name="barcode" size={22} /> {items.length ? 'Keep scanning' : 'Start scanning'}
        </button>
        <div className="segmented" role="group" aria-label="Mostly">
          {OFFERED_FORMATS.map((f) => (
            <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)}>
              {FORMAT_LABELS[f]}
            </button>
          ))}
        </div>
        {members.length > 1 && (
          <div className="segmented" role="group" aria-label="Whose records">
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={m.id === owner}
                onClick={() => setOwnerId(m.id)}
              >
                <span className="chip chip-sm" style={{ background: m.color }} aria-hidden="true" />
                {m.name}
              </button>
            ))}
          </div>
        )}
      </div>
      {!online && <p className="muted">Scanning needs a signal.</p>}

      {result && (
        <p className="stack-result" role="status">
          ✓{' '}
          {[
            result.added && `${count(result.added)} added`,
            result.updated && `${count(result.updated)} updated`,
          ]
            .filter(Boolean)
            .join(', ')}
          . <Link to="/collection">See the shelf</Link>
        </p>
      )}

      {toPick.length > 1 && (
        <p>
          <button
            type="button"
            className="btn"
            disabled={saving !== null}
            onClick={() => setChoosing({ code: toPick[0].code, run: 1 })}
          >
            Pick the pressings, one by one ({toPick.length})
          </button>
        </p>
      )}

      {(Object.keys(GROUPS) as Group[]).map((g) => {
        const rows = items
          .map((item) => ({
            item,
            target: item.state === 'found' ? targetOf(records, item, owner) : null,
          }))
          .filter((x) => groupOf(x.item, x.target) === g)
        if (!rows.length) return null
        return (
          <section key={g}>
            <h3 className="stack-group">
              {GROUPS[g]} <span className="muted">({rows.length})</span>
            </h3>
            <ul className="stack-list">
              {rows.map(({ item: i, target }) => (
                <Row
                  key={i.code}
                  item={i}
                  target={target}
                  members={members}
                  disabled={saving !== null}
                  onChange={(next) => patch(i.code, next)}
                  onAnswer={(next) => answer(i.code, next)}
                  onChoose={() => setChoosing({ code: i.code, run: 0 })}
                  onRetry={() => lookUp(i.code)}
                  onRemove={() => change((all) => all.filter((x) => x.code !== i.code))}
                />
              ))}
            </ul>
          </section>
        )
      })}
      {items.some((i) => i.list[0]?.discogsId) && <DiscogsCredit />}

      {items.length > 0 && (
        <div className="stack-save">
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={ready.length === 0 || saving !== null || waiting > 0 || !owner}
            onClick={() => void save()}
          >
            {saving
              ? `Saving ${Math.min(saving.done + 1, saving.of)} of ${saving.of}…`
              : waiting > 0
                ? `Looking up ${waiting}…`
                : action}
          </button>
          {saving && <span className="muted small">Keep this page open until it finishes.</span>}
        </div>
      )}

      {beingPicked && choosing && (
        <PressingChooser
          key={beingPicked.code}
          list={beingPicked.list}
          entry={pickedFrom?.kind === 'copy' ? pickedFrom.record : undefined}
          progress={
            choosing.run && toPick.length + choosing.run > 2
              ? `${choosing.run} of ${choosing.run - 1 + toPick.length}`
              : undefined
          }
          onPick={(pick) => chosen({ pick, picked: true, unsure: false })}
          onUnsure={() => chosen({ pick: 0, picked: false, unsure: true })}
          onClose={() => setChoosing(null)}
        />
      )}

      {scanning && (
        <BarcodeScanner keepOpen status={status} onCode={add} onClose={() => setScanning(false)} />
      )}
    </section>
  )
}

function Row({
  item,
  target,
  members,
  disabled,
  onChange,
  onAnswer,
  onChoose,
  onRetry,
  onRemove,
}: {
  item: StackItem
  target: Target | null
  members: Member[]
  disabled: boolean
  onChange: (next: Partial<StackItem>) => void
  onAnswer: (next: Partial<StackItem>) => void
  onChoose: () => void
  onRetry: () => void
  onRemove: () => void
}) {
  const p = item.list[item.pick]
  const copy = target?.kind === 'copy' ? target : null
  const plan = planOf(item, target)
  const has = target !== null && target.kind !== 'new'
  // Nothing to tick when there is nothing to do, or it isn't clear to which copy.
  const idle = has && (!plan || (!plan.fills.length && !(item.replace && plan.replaces.length)))
  return (
    <li className="stack-item">
      {item.state === 'found' && p ? (
        <>
          <input
            type="checkbox"
            checked={item.include && !idle}
            disabled={disabled || idle}
            aria-label={`${has ? 'Update' : 'Add'} ${p.title}`}
            onChange={(e) => onChange({ include: e.target.checked })}
          />
          <Sleeve artist={p.artist} title={p.title} coverUrl={p.coverUrl} size="sm" />
          <div className="list-main">
            <span className="list-title">{p.title}</span>
            <span className="list-artist">{p.artist}</span>
            {item.list.length === 1 ? (
              <span className="pressing-line">{pressingLine(p)}</span>
            ) : (
              target?.kind !== 'which' && (
                <PressingChoice
                  list={item.list}
                  pick={item.picked ? item.pick : null}
                  unsure={item.unsure}
                  disabled={disabled}
                  onOpen={onChoose}
                />
              )
            )}
            {has && (
              <span className="badge">
                {copy?.different ? 'You have another pressing' : 'On your shelf'}
              </span>
            )}
            {target?.kind === 'new' && target.other && (
              <span className="badge">
                You have it on {FORMAT_LABELS[target.other.format ?? 'vinyl']}
              </span>
            )}
            {target?.kind === 'which' && (
              <CopyPicker
                copies={target.copies}
                members={members}
                disabled={disabled}
                onPick={(id) => onAnswer({ copy: id })}
              />
            )}
            {plan && (
              <UpdatePreview
                record={copy!.record}
                plan={plan}
                replace={Boolean(item.replace)}
                disabled={disabled}
                onReplace={(replace) =>
                  onChange({ replace, include: replace || plan.fills.length > 0 })
                }
              />
            )}
            {copy && !plan && <span className="muted small">Checking for anything new…</span>}
            {(has || item.asNew) && (
              <button
                type="button"
                className="linklike small"
                disabled={disabled}
                onClick={() =>
                  item.asNew
                    ? onAnswer({ asNew: false })
                    : onChange({ asNew: true, include: true, known: undefined })
                }
              >
                {item.asNew ? 'Not another copy: update the one I have' : 'Add as another copy'}
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="list-main">
          <span className="list-title">{item.code}</span>
          <span className="list-artist">
            {item.state === 'waiting' && 'Looking it up…'}
            {item.state === 'none' && (
              <>
                Not listed. <Link to="/record/new?mode=type">Type it in</Link>
              </>
            )}
            {item.state === 'failed' && (
              <>
                The lookup didn&rsquo;t answer.{' '}
                <button type="button" className="linklike" onClick={onRetry}>
                  Try again
                </button>
              </>
            )}
          </span>
        </div>
      )}
      <button
        type="button"
        className="icon-btn"
        disabled={disabled}
        aria-label={`Remove ${p?.title ?? item.code} from the pile`}
        onClick={onRemove}
      >
        <Icon name="close" size={15} />
      </button>
    </li>
  )
}
