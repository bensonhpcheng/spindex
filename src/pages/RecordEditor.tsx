import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { addRecord, setCover, setTracks, updateRecord, useRecords } from '../lib/recordsStore'
import { findTracklist, tracksForRelease } from '../lib/tracklist'
import { lookupRecordCover } from '../lib/coverLookup'
import { myMemberId } from '../lib/me'
import { detectEdition, hasRealCover, isDataCover } from '../lib/records'
import { fulfilled } from '../lib/wants'
import { removeWant, useWants } from '../lib/wantsStore'
import RecordForm from '../components/RecordForm'
import Icon from '../components/Icon'

/** /record/new and /record/:id/edit. */
export default function RecordEditor() {
  const { id } = useParams()
  // T-20 "I bought it": /record/new?artist=…&title=… arrives prefilled.
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { user, accountId } = useAuth()
  const { members, loading: membersLoading } = useMembers(accountId)
  const { records, loading: recordsLoading } = useRecords()
  const { wants } = useWants(accountId)

  if (!accountId || (id && recordsLoading)) return null
  if (membersLoading || members.length === 0) {
    return (
      <p className="muted" role="status">
        Setting up your shelf… The first time needs a connection.
      </p>
    )
  }

  const existing = id ? records.find((r) => r.id === id) : undefined
  if (id && !existing) {
    return (
      <section className="not-found">
        <h2>That record isn&rsquo;t on the shelf</h2>
        <Link to="/collection" className="btn">
          Back to the shelf
        </Link>
      </section>
    )
  }

  // T-03: owner defaults to the signed-in user's member. v1 members are labels
  // (authUid is reserved), and the first member is created from the auth
  // profile at sign-up (T-02), so it is the signed-in user's member.
  const mode = params.get('mode')
  const defaultOwner = myMemberId(members, user?.uid, accountId) ?? ''

  return (
    <section className="editor">
      <Link to={existing ? `/record/${existing.id}` : '/add'} className="back-link">
        <Icon name="back" /> {existing ? 'Back' : 'Other ways to add'}
      </Link>
      <h2>{existing ? 'Edit record' : 'Add a record'}</h2>

      <RecordForm
        // Another number to look up is another record: start the form afresh.
        key={id ?? params.toString()}
        mode={mode === 'search' || mode === 'type' ? mode : undefined}
        initialTerm={params.get('q') ?? undefined}
        initialCode={params.get('code') ?? undefined}
        members={members}
        others={existing ? records.filter((r) => r.id !== existing.id) : records}
        onUpdated={existing ? undefined : (id) => navigate(`/record/${id}`, { replace: true })}
        submitLabel={existing ? 'Save changes' : 'Add to shelf'}
        initial={{
          artist: existing?.artist ?? params.get('artist') ?? '',
          title: existing?.title ?? params.get('title') ?? '',
          year: existing?.year?.toString() ?? '',
          pressYear: existing?.pressYear?.toString() ?? '',
          ownerMemberId: existing?.ownerMemberId ?? defaultOwner,
          notes: existing?.notes ?? '',
          coverUrl: existing?.coverUrl ?? '',
          format: existing?.format ?? (params.get('format') === 'cd' ? 'cd' : 'vinyl'),
          edition: existing?.edition ?? detectEdition(params.get('title') ?? ''),
          variant: existing?.variant ?? '',
        }}
        onCancel={() => navigate(-1)}
        onSubmit={(input, pressing) => {
          // ADR-054: label and catalog number, in the shape the sheet import uses.
          const extras = {
            label: pressing?.label,
            catalogNo: pressing?.catalogNo,
            discogsReleaseId: pressing?.discogsId ? String(pressing.discogsId) : null,
            genres: pressing?.genres,
          }
          // The scanned pressing's own tracklist first; then the album's, by name.
          const tracks = async () =>
            (pressing?.tracks?.length ? pressing.tracks : null) ??
            (pressing?.releaseId
              ? await tracksForRelease(pressing.releaseId).catch(() => null)
              : null) ??
            (await findTracklist(input.artist, input.title, input.format ?? 'vinyl'))
          if (existing) {
            // ADR-055: emptying the pressing year has to be said out loud, or it would stay.
            const cleared = existing.pressYear && !input.pressYear ? { pressYear: null } : {}
            updateRecord(accountId, existing.id, { ...input, ...cleared }, extras)
            if (pressing && !existing.tracks?.length) {
              const id = existing.id
              void tracks()
                .then((found) => found && setTracks(accountId, id, found))
                .catch(() => undefined)
            }
            // ADR-051: a new edition or new details can mean a different cover. Your photo
            // and generated art chosen on purpose are never replaced; neither is a cover
            // picked in this edit.
            const editionChanged =
              (input.edition ?? 'standard') !== (existing.edition ?? 'standard') ||
              (input.variant ?? '') !== (existing.variant ?? '')
            const keepCover =
              !hasRealCover(input.coverUrl) ||
              isDataCover(input.coverUrl) ||
              input.coverUrl !== existing.coverUrl
            if (editionChanged && !keepCover) {
              const id = existing.id
              void lookupRecordCover(input).then(
                (url) => url && url !== input.coverUrl && setCover(accountId, id, url),
              )
            }
            navigate(`/record/${existing.id}`, { replace: true })
          } else {
            const newId = addRecord(accountId, input, extras)
            // ADR-057: bought, so it comes off the wantlist.
            for (const w of fulfilled(wants, { ...input, ...extras })) removeWant(accountId, w.id)
            // No cover chosen: look one up in the background and fill it in if found.
            if (!input.coverUrl) {
              // ADR-050: the shared, cached lookup, so a Buy next album keeps the cover you saw.
              void lookupRecordCover(input).then((url) => url && setCover(accountId, newId, url))
            }
            // ADR-047: and its tracklist, so a compilation is searchable by every artist on it.
            void tracks()
              .then((found) => found && setTracks(accountId, newId, found))
              .catch(() => undefined)
            navigate(`/record/${newId}`, { replace: true })
          }
        }}
      />
    </section>
  )
}
