import { useEffect, useState } from 'react'
import { onSnapshot } from 'firebase/firestore'
import { useAuth } from '../lib/AuthContext'
import { INVITE_DAYS, accessRef, createInvite, inviteUrl, removeAccess } from '../lib/accounts'
import { myMemberId } from '../lib/me'
import { redirectUri } from '../lib/spotifyApi'
import { personName } from '../lib/types'
import type { Member } from '../lib/types'

interface Access {
  uid: string
  memberId: string
  name: string
}

/**
 * ADR-048: share one shelf. The owner invites a label (e.g. "Robin") with a
 * single-use link; that person signs in with their own Google account and
 * works in this collection from their own devices.
 */
export default function SharingCard({ members }: { members: Member[] }) {
  const { user, accountId, joined, leaveShared } = useAuth()
  const [access, setAccess] = useState<Access[]>([])
  const [link, setLink] = useState<{ memberId: string; url: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    if (!accountId) return
    // Only the owner can list who joined; anyone else (or an unpublished rule) just sees none.
    if (joined) return
    try {
      return subscribe(accountId)
    } catch {
      setAccess([])
    }
    function subscribe(id: string) {
      return onSnapshot(
        accessRef(id),
        (snap) =>
          setAccess(
            snap.docs.map((d) => ({
              uid: d.id,
              memberId: String(d.get('memberId') ?? ''),
              name: String(d.get('name') ?? ''),
            })),
          ),
        () => setAccess([]),
      )
    }
  }, [accountId, joined])

  if (!user || !accountId) return null
  const me = myMemberId(members, user.uid, accountId)

  if (joined) {
    const mine = members.find((m) => m.id === me)
    return (
      <div className="settings-card">
        <h3>Shared collection</h3>
        <p className="muted">
          You&rsquo;re signed in to a shared shelf{mine ? ` as ${mine.name}` : ''}. Your Spotify
          upload and turntable plays are yours; the records are shared.
        </p>
        <button
          type="button"
          className="btn btn-ghost btn-danger"
          onClick={() => {
            if (
              window.confirm('Leave this shared collection? You can only rejoin with a new invite.')
            )
              void leaveShared()
          }}
        >
          Leave shared collection
        </button>
      </div>
    )
  }

  async function invite(member: Member) {
    setBusy(member.id)
    setNote(null)
    setLink(null) // an earlier link may be used up
    try {
      const code = await createInvite(accountId!, member.id, member.name, personName(user!))
      setLink({ memberId: member.id, url: inviteUrl(accountId!, code) })
    } catch {
      setNote('Could not create the invite. Are the latest database rules published?')
    } finally {
      setBusy(null)
    }
  }

  async function share(url: string, name: string) {
    const text = `Join my record shelf on Spindex as ${name}`
    if (navigator.share) {
      await navigator.share({ title: 'Spindex', text, url }).catch(() => undefined)
    } else {
      await navigator.clipboard.writeText(url).catch(() => undefined)
      setNote('Link copied.')
    }
  }

  // Their own shelf, not this one: just the plain address.
  async function shareApp() {
    const url = redirectUri() + '?openExternalBrowser=1'
    if (navigator.share) {
      await navigator
        .share({ title: 'Spindex', text: 'Keep track of your records with Spindex', url })
        .catch(() => undefined)
    } else {
      await navigator.clipboard.writeText(url).catch(() => undefined)
      setNote('Link copied.')
    }
  }

  const others = members.filter((m) => m.id !== me)

  return (
    <div className="settings-card">
      <h3>Share this shelf</h3>
      {user.isAnonymous ? (
        <p className="muted">Sync with Google first, then you can invite someone to this shelf.</p>
      ) : others.length === 0 ? (
        <p className="muted">
          Add an owner label below (e.g. a partner&rsquo;s name), then invite them here. They sign
          in with their own Google account and get their own Spotify suggestions and play log, on
          the same shelf.
        </p>
      ) : (
        <>
          <p className="muted">
            Each person signs in with their own Google account and gets their own Spotify
            suggestions and play log, on the same shelf.
          </p>
          <ul className="share-list">
            {others.map((m) => {
              const joinedAs = access.find((a) => a.memberId === m.id)
              return (
                <li key={m.id}>
                  <span
                    className="chip chip-sm"
                    style={{ background: m.color }}
                    aria-hidden="true"
                  />
                  <span className="share-name">
                    {m.name}
                    <span className="muted small">
                      {joinedAs ? ` · signed in${joinedAs.name ? ` as ${joinedAs.name}` : ''}` : ''}
                    </span>
                  </span>
                  {joinedAs ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost btn-danger"
                      onClick={() => {
                        if (window.confirm(`Remove ${m.name}'s access? Their records stay.`))
                          void removeAccess(accountId, joinedAs.uid, m.id)
                      }}
                    >
                      Remove access
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy === m.id}
                      onClick={() => void invite(m)}
                    >
                      {busy === m.id ? 'Creating…' : 'Invite'}
                    </button>
                  )}
                  {link?.memberId === m.id && (
                    <div className="invite-link">
                      <input
                        readOnly
                        value={link.url}
                        aria-label={`Invite link for ${m.name}`}
                        onFocus={(e) => e.target.select()}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => void share(link.url, m.name)}
                      >
                        Share link
                      </button>
                      <span className="muted small">
                        Works once, for {INVITE_DAYS} days. Send it to {m.name} only.
                      </span>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      <p className="muted small own-shelf">
        An invite lets someone see, edit and delete everything here. For a friend with their own
        records, share the app instead: they get a separate, private shelf.{' '}
        <button type="button" className="linklike" onClick={() => void shareApp()}>
          Share the app
        </button>
      </p>
      {note && <p className="muted small">{note}</p>}
    </div>
  )
}
