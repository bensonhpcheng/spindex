import { useEffect, useState } from 'react'
import { onSnapshot, orderBy, query } from 'firebase/firestore'
import { membersRef } from './accounts'
import type { Member } from './types'

interface MembersState {
  members: Member[]
  loading: boolean
  error: string | null
}

/**
 * Live member list. onSnapshot serves from the persistent cache first, so this
 * resolves offline as well as online.
 */
export function useMembers(accountId: string | null): MembersState {
  const [state, setState] = useState<MembersState>({
    members: [],
    loading: true,
    error: null,
  })

  useEffect(() => {
    if (!accountId) {
      setState({ members: [], loading: false, error: null })
      return
    }
    return onSnapshot(
      query(membersRef(accountId), orderBy('createdAt', 'asc')),
      (snap) => {
        setState({
          members: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Member),
          // Every shelf has a label. None yet means a new one is still being set up,
          // and a record saved now would have no owner.
          loading: snap.empty,
          error: null,
        })
      },
      () => setState({ members: [], loading: false, error: 'Could not load members.' }),
    )
  }, [accountId])

  return state
}
