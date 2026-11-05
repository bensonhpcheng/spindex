import { useState } from 'react'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { accountIdFor, addMember, deleteMember, recolorMember, renameMember } from '../lib/accounts'
import { MEMBER_COLORS, validateMemberName } from '../lib/types'

export default function Members() {
  const { user } = useAuth()
  const accountId = user ? accountIdFor(user) : null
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

  return (
    <section>
      <h2>Members</h2>
      <p>
        Members are labels for who owns which record. They do not sign in separately — everyone
        shares this account.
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
          Add a member
          <input value={newName} onChange={(e) => setNewName(e.target.value)} />
        </label>
        <button type="submit">Add</button>
      </form>

      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}
    </section>
  )
}
