import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  existing: [] as { artist: string; title: string }[],
  members: [{ id: 'm1', name: 'Me' }],
  commits: 0,
  failOnCommit: 0,
  written: 0,
}))

vi.mock('./firebase', () => ({ db: {} }))

vi.mock('./syncErrors', () => ({
  reportSyncError: vi.fn(),
}))

vi.mock('firebase/firestore', () => ({
  Timestamp: class Timestamp {},
  collection: (_db: unknown, ...path: string[]) => ({ path }),
  deleteDoc: vi.fn(),
  doc: (...args: unknown[]) => ({ args }),
  getDoc: vi.fn(),
  getDocs: vi.fn(async (ref: { path?: string[] }) => {
    const path = ref.path ?? []
    if (path.at(-1) === 'members') {
      return {
        docs: state.members.map((m) => ({
          id: m.id,
          get: (key: string) => (key === 'name' ? m.name : undefined),
        })),
      }
    }
    return {
      docs: state.existing.map((r) => ({
        get: (key: string) => (key === 'artist' ? r.artist : key === 'title' ? r.title : undefined),
      })),
    }
  }),
  getDocsFromCache: vi.fn(),
  limit: vi.fn(),
  query: vi.fn(),
  serverTimestamp: () => 'ts',
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  where: vi.fn(),
  writeBatch: () => ({
    set: () => {
      state.written++
    },
    commit: async () => {
      state.commits++
      if (state.failOnCommit && state.commits === state.failOnCommit) {
        throw new Error('permission-denied')
      }
    },
  }),
}))

const { copyIntoAccount } = await import('./accounts')
const { reportSyncError } = await import('./syncErrors')

const item = (artist: string, title: string) => ({
  data: { artist, title },
  ownerName: 'Me',
})

describe('copyIntoAccount', () => {
  beforeEach(() => {
    state.existing = []
    state.members = [{ id: 'm1', name: 'Me' }]
    state.commits = 0
    state.failOnCommit = 0
    state.written = 0
    vi.mocked(reportSyncError).mockClear()
  })

  it('returns only after every batch commit finishes', async () => {
    let release: (() => void) | undefined
    const blocked = new Promise<void>((resolve) => {
      release = resolve
    })
    const batchCommit = vi.fn(async () => {
      state.commits++
      await blocked
    })
    const firestore = await import('firebase/firestore')
    vi.spyOn(firestore, 'writeBatch').mockReturnValue({
      set: () => {
        state.written++
      },
      commit: batchCommit,
    } as never)

    let settled = false
    const pending = copyIntoAccount('acct', [item('Eagles', 'Hotel California')]).then((n) => {
      settled = true
      return n
    })
    await vi.waitFor(() => expect(batchCommit).toHaveBeenCalledTimes(1))
    expect(settled).toBe(false)
    release?.()
    await expect(pending).resolves.toBe(1)
    vi.mocked(firestore.writeBatch).mockRestore()
  })

  it('returns 0 when every local record is already on the target shelf', async () => {
    state.existing = [{ artist: 'Eagles', title: 'Hotel California' }]
    await expect(copyIntoAccount('acct', [item('Eagles', 'Hotel California')])).resolves.toBe(0)
    expect(state.commits).toBe(0)
  })

  it('does not report success when a batch commit fails', async () => {
    state.failOnCommit = 1
    await expect(copyIntoAccount('acct', [item('Eagles', 'Hotel California')])).rejects.toThrow(
      'permission-denied',
    )
    expect(reportSyncError).toHaveBeenCalled()
  })
})
