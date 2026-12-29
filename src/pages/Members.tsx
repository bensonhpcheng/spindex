import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { addMember, deleteMember, recolorMember, renameMember } from '../lib/accounts'
import { MEMBER_COLORS, validateMemberName } from '../lib/types'
import DeleteAccount from '../components/DeleteAccount'
import DownloadRecords from '../components/DownloadRecords'
import SyncCard from '../components/SyncCard'
import SharingCard from '../components/SharingCard'
import DeviceCheck from '../components/DeviceCheck'
import DiscogsCard from '../components/DiscogsCard'
import SpotifyCard from '../components/SpotifyCard'
import { TemplateDownload } from './Import'
import { useHoldUpdate } from '../lib/updateHold'

export default function Members() {
  return (
    <section className="settings">
      <h2 className="settings-title">Settings</h2>
      <h3 className="settings-group">Account</h3>
      {/* Outside the part that waits for a shelf: switching shelves mustn't lose its message. */}
      <SyncCard />
      <ShelfSettings />
      <DeleteAccount />
    </section>
  )
}

function ShelfSettings() {
  const { user, accountId, joined } = useAuth()
  const { members, loading } = useMembers(accountId)

  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  useHoldUpdate(editingId !== null || newName.trim() !== '')
  const [message, setMessage] = useState<string | null>(null)

  if (!accountId) return null
  if (loading) return <p>Loading members…</p>

  // ADR-066: someone who joined looks after their own label only.
  const editable = joined ? members.filter((m) => m.authUid === user?.uid) : members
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

  return (
    <>
      <SharingCard members={members} />

      <h3>{joined ? 'Your label' : 'Owner labels'}</h3>
      <p className="muted">
        {joined
          ? 'How your records are marked on this shelf. The other labels belong to its owner.'
          : 'Who each record belongs to. A label only signs in if you invite it under Share this shelf. With one label, owners stay hidden everywhere.'}
      </p>

      <ul className="members">
        {editable.map((member) => (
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
                {!joined && (
                  <button type="button" onClick={() => void onDelete(member.id, member.name)}>
                    Delete
                  </button>
                )}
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

      {!joined && (
        <form onSubmit={onAdd}>
          <label>
            Add a label
            <input value={newName} onChange={(e) => setNewName(e.target.value)} />
          </label>
          <button type="submit">Add</button>
        </form>
      )}

      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}

      <h3 className="settings-group">Connections</h3>
      <DiscogsCard />
      <SpotifyCard />

      <h3 className="settings-group">Data</h3>
      <div className="settings-card">
        <h3>Spreadsheet</h3>
        <p className="muted">Bring in a collection you keep in Excel or Google Sheets.</p>
        <Link to="/import" className="btn">
          Import from sheet
        </Link>
        <TemplateDownload ownerNames={members.map((m) => m.name)} />
      </div>

      <div className="settings-card">
        <h3>Your copy</h3>
        <p className="muted">
          All your records and your wantlist as a spreadsheet. Opens in Excel, Numbers or Google
          Sheets, and can be imported here again. Covers aren&rsquo;t in it.
        </p>
        <DownloadRecords />
      </div>

      <div className="settings-card">
        <h3>Covers</h3>
        <p className="muted">Check and replace the covers found for your records.</p>
        <Link to="/covers" className="btn">
          Review covers
        </Link>
      </div>
      <DeviceCheck />
    </>
  )
}
