import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { addMember, deleteMember, recolorMember, renameMember } from '../lib/accounts'
import { MEMBER_COLORS, validateMemberName } from '../lib/types'
import SharingCard from '../components/SharingCard'
import DeviceCheck from '../components/DeviceCheck'
import DiscogsCard from '../components/DiscogsCard'
import { TemplateDownload } from './Import'

export default function Members() {
  const { user, accountId, linkGoogle, switchToExisting, signOut } = useAuth()
  const { members, loading } = useMembers(accountId)

  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  if (!accountId) return null
  if (loading) return <p>Loading members…</p>

  const names = members.map((m) => m.name)
  const usedColors = members.map((m) => m.color)

  async function onAdd(event: React.FormEvent) {
    event.preventDefault()
    const result = validateMemberName(newName, names)
    if (!result.ok) return setMessage(result.error)
    await addMember(accountId!, result.name, usedColors)
    setNewName('')
    setMessage(null)
  }

  async function onRename(id: string) {
    const others = members.filter((m) => m.id !== id).map((m) => m.name)
    const result = validateMemberName(editingName, others)
    if (!result.ok) return setMessage(result.error)
    await renameMember(accountId!, id, result.name)
    setEditingId(null)
    setMessage(null)
  }

  async function onDelete(id: string, name: string) {
    try {
      await deleteMember(accountId!, id, name, members.length)
      setMessage(null)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not delete that member.')
    }
  }

  async function onBackup() {
    const result = await linkGoogle()
    if (result !== 'exists') return
    const ok = window.confirm(
      'This Google account already has your Spindex collection. Load it on this device? ' +
        'Any records added on this device so far will be copied into it.',
    )
    if (!ok) return
    const moved = await switchToExisting()
    setMessage(
      moved === 'failed'
        ? 'Could not switch collections. Please try again.'
        : moved > 0
          ? `Switched. ${moved} ${moved === 1 ? 'record' : 'records'} from this device were added.`
          : 'Switched to your backed-up collection.',
    )
  }

  return (
    <section className="settings">
      <h1 className="settings-title">Settings</h1>

      <h2 className="settings-group">Account</h2>
      <div className="settings-card">
        <h3>Sync &amp; backup</h3>
        {user?.isAnonymous ? (
          <>
            <p className="sync-state">
              <span className="status-dot status-dot-warn" aria-hidden="true" /> This device only
            </p>
            <p className="muted">
              Connect a Google account to see the same collection on your phone, computer and the
              record-station iPad, and to keep it if this browser&rsquo;s data is cleared. Do this
              on every device, with the same Google account.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => void onBackup()}>
              Sync with Google
            </button>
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
            <button type="button" className="btn" onClick={() => void signOut()}>
              Sign out of this device
            </button>
          </>
        )}
      </div>

      <SharingCard members={members} />

      <h3>Owner labels</h3>
      <p className="muted">
        Who each record belongs to. A label only signs in if you invite it under Share this shelf.
        With one label, owners stay hidden everywhere.
      </p>

      <ul className="members">
        {members.map((member) => (
          <li key={member.id}>
            <span className="chip" style={{ background: member.color }} aria-hidden="true" />

            {editingId === member.id ? (
              <>
                <input
                  aria-label={`Rename ${member.name}`}
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                />
                <button type="button" onClick={() => void onRename(member.id)}>
                  Save
                </button>
                <button type="button" onClick={() => setEditingId(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <span className="member-name">{member.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(member.id)
                    setEditingName(member.name)
                  }}
                >
                  Rename
                </button>
                <button type="button" onClick={() => void onDelete(member.id, member.name)}>
                  Delete
                </button>
              </>
            )}

            <span className="colors">
              {MEMBER_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className="swatch"
                  aria-label={`Set ${member.name}'s colour`}
                  aria-pressed={member.color === color}
                  style={{ background: color }}
                  onClick={() => void recolorMember(accountId!, member.id, color)}
                />
              ))}
            </span>
          </li>
        ))}
      </ul>

      <form onSubmit={onAdd}>
        <label>
          Add a label
          <input value={newName} onChange={(e) => setNewName(e.target.value)} />
        </label>
        <button type="submit">Add</button>
      </form>

      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}

      <h2 className="settings-group">Connections</h2>
      <DiscogsCard />
      <div className="settings-card">
        <h3>Spotify</h3>
        <p className="muted">Your Spotify data export ranks the albums worth buying.</p>
        <Link to="/buy" className="btn">
          Upload or update it in Buy
        </Link>
      </div>

      <h2 className="settings-group">Data</h2>
      <div className="settings-card">
        <h3>Spreadsheet</h3>
        <p className="muted">Bring in a collection you keep in Excel or Google Sheets.</p>
        <Link to="/import" className="btn">
          Import from sheet
        </Link>
        <TemplateDownload ownerNames={members.map((m) => m.name)} />
      </div>

      <div className="settings-card">
        <h3>Covers</h3>
        <p className="muted">Check and replace the covers found for your records.</p>
        <Link to="/covers" className="btn">
          Review covers
        </Link>
      </div>
      <DeviceCheck />
    </section>
  )
}
