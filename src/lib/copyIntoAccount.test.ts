import { beforeEach, expect, it, vi } from 'vitest'

const cloud = vi.hoisted(() => ({
  shelf: [] as Record<string, unknown>[],
  saved: [] as Record<string, unknown>[],
  refuses: (_: Record<string, unknown>) => false as boolean,
}))
vi.mock('./firebase', () => ({ db: {}, auth: {} }))
vi.mock('firebase/firestore', async (original) => {
  const snap = (rows: Record<string, unknown>[]) => ({
    docs: rows.map((r, i) => ({ id: `d${i}`, data: () => r, get: (k: string) => r[k] })),
  })
  return {
    ...(await original<object>()),
    collection: (_: unknown, ...path: string[]) => path.at(-1),
    doc: () => ({}),
    serverTimestamp: () => 'now',
    getDocs: async (ref: string) => snap(ref === 'members' ? [{ name: 'Sam' }] : cloud.shelf),
    writeBatch: () => {
      const rows: Record<string, unknown>[] = []
      return {
        set: (_: unknown, row: Record<string, unknown>) => rows.push(row),
        commit: async () => {
          if (rows.some(cloud.refuses)) throw new Error('permission-denied')
          cloud.saved.push(...rows)
        },
      }
    },
  }
})
import { copyIntoAccount } from './accounts'

const item = (title: string, format = 'vinyl') => ({
  data: { artist: 'The Lanterns', title, format },
  ownerName: 'Sam',
})

beforeEach(() => {
  cloud.shelf = []
  cloud.saved = []
  cloud.refuses = () => false
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

it('counts only what arrived, and one refused record does not sink the rest (ADR-063)', async () => {
  cloud.refuses = (r) => r.title === 'Bad One'
  expect(await copyIntoAccount('a', [item('Night Garden'), item('Bad One'), item('Tides')])).toBe(2)
  expect(cloud.saved.map((r) => r.title)).toEqual(['Night Garden', 'Tides'])
})

it('keeps the CD when the shelf already has the vinyl, and skips a true double', async () => {
  cloud.shelf = [{ artist: 'The Lanterns', title: 'Night Garden' }]
  expect(await copyIntoAccount('a', [item('Night Garden', 'cd'), item('Night Garden')])).toBe(1)
  expect(cloud.saved.map((r) => r.format)).toEqual(['cd'])
})
