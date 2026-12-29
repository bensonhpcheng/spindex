// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  increment,
  collection,
  getDocs,
  serverTimestamp,
  writeBatch,
  Timestamp,
  updateDoc,
} from 'firebase/firestore'
import { buildNewRecord } from '../../src/lib/records'
import { parseExport, summarize } from '../../src/lib/listening'

const ALICE = 'alice-uid'
const BOB = 'bob-uid'

let testEnv: RulesTestEnvironment

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'spindex-rules-test',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  })
})

afterAll(async () => {
  await testEnv?.cleanup()
})

beforeEach(async () => {
  await testEnv.clearFirestore()
  // Seed both accounts with rules disabled so tests start from a known state.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    for (const uid of [ALICE, BOB]) {
      await setDoc(doc(db, 'accounts', uid), {
        name: `${uid} collection`,
        ownerAuthUid: uid,
        createdAt: new Date(),
      })
      await setDoc(doc(db, 'accounts', uid, 'members', 'member-1'), {
        name: 'First member',
        color: '#e2574c',
        authUid: null,
        createdAt: new Date(),
      })
      await setDoc(doc(db, 'accounts', uid, 'records', 'record-1'), {
        artist: 'Test Artist',
        title: 'Test Title',
        ownerMemberId: 'member-1',
      })
    }
  })
})

const aliceDb = () => testEnv.authenticatedContext(ALICE).firestore()
const bobDb = () => testEnv.authenticatedContext(BOB).firestore()
const anonDb = () => testEnv.unauthenticatedContext().firestore()

describe('own account access', () => {
  it('reads its own account document', async () => {
    await assertSucceeds(getDoc(doc(aliceDb(), 'accounts', ALICE)))
  })

  it('reads and writes its own members', async () => {
    const db = aliceDb()
    await assertSucceeds(getDocs(collection(db, 'accounts', ALICE, 'members')))
    await assertSucceeds(
      setDoc(doc(db, 'accounts', ALICE, 'members', 'member-2'), {
        name: 'Sarah',
        color: '#3d8fd1',
        authUid: null,
        createdAt: new Date(),
      }),
    )
    await assertSucceeds(deleteDoc(doc(db, 'accounts', ALICE, 'members', 'member-2')))
  })

  it('reads and writes its own records and wishlist', async () => {
    const db = aliceDb()
    await assertSucceeds(getDocs(collection(db, 'accounts', ALICE, 'records')))
    await assertSucceeds(
      setDoc(doc(db, 'accounts', ALICE, 'wishlist', 'w1'), { artist: 'A', title: 'B' }),
    )
  })

  it('creates its own account when ownerAuthUid matches', async () => {
    await testEnv.clearFirestore()
    await assertSucceeds(
      setDoc(doc(aliceDb(), 'accounts', ALICE), {
        name: 'Mine',
        ownerAuthUid: ALICE,
        createdAt: new Date(),
      }),
    )
  })
})

describe('cross-account isolation', () => {
  it('cannot read another account document', async () => {
    await assertFails(getDoc(doc(bobDb(), 'accounts', ALICE)))
  })

  it('cannot read another account members', async () => {
    await assertFails(getDocs(collection(bobDb(), 'accounts', ALICE, 'members')))
  })

  it('cannot write into another account members', async () => {
    await assertFails(
      setDoc(doc(bobDb(), 'accounts', ALICE, 'members', 'intruder'), {
        name: 'Intruder',
        color: '#000000',
        authUid: null,
        createdAt: new Date(),
      }),
    )
  })

  it('cannot read or delete another account records', async () => {
    await assertFails(getDocs(collection(bobDb(), 'accounts', ALICE, 'records')))
    await assertFails(deleteDoc(doc(bobDb(), 'accounts', ALICE, 'records', 'record-1')))
  })

  it('cannot read another account wishlist', async () => {
    await assertFails(getDocs(collection(bobDb(), 'accounts', ALICE, 'wishlist')))
  })
})

describe('account document integrity', () => {
  it('cannot create an account whose ownerAuthUid is someone else', async () => {
    await testEnv.clearFirestore()
    await assertFails(
      setDoc(doc(aliceDb(), 'accounts', ALICE), {
        name: 'Spoofed',
        ownerAuthUid: BOB,
        createdAt: new Date(),
      }),
    )
  })

  it('cannot reassign ownerAuthUid by update', async () => {
    await assertFails(
      setDoc(doc(aliceDb(), 'accounts', ALICE), {
        name: 'Handed over',
        ownerAuthUid: BOB,
        createdAt: new Date(),
      }),
    )
  })

  it('only its owner can delete an account, and everything in it (ADR-066)', async () => {
    await assertFails(deleteDoc(doc(bobDb(), 'accounts', ALICE)))
    await assertSucceeds(deleteDoc(doc(aliceDb(), 'accounts', ALICE)))
    for (const part of [
      'records',
      'plays',
      'listening',
      'wishlist',
      'invites',
      'access',
      'members',
    ])
      await assertSucceeds(deleteDoc(doc(aliceDb(), 'accounts', ALICE, part, 'x')))
  })
})

describe('unauthenticated access', () => {
  it('cannot read any account', async () => {
    await assertFails(getDoc(doc(anonDb(), 'accounts', ALICE)))
  })

  it('cannot read the shared cache', async () => {
    await assertFails(getDoc(doc(anonDb(), 'cache', 'releases')))
  })
})

describe('shared release cache', () => {
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'cache', 'releases'), { seeded: true })
    })
  })

  it('is readable by any signed-in user', async () => {
    await assertSucceeds(getDoc(doc(bobDb(), 'cache', 'releases')))
  })

  it('is not writable by clients — only the Worker writes it', async () => {
    await assertFails(setDoc(doc(aliceDb(), 'cache', 'releases'), { tampered: true }))
  })
})

describe('deny-by-default', () => {
  it('rejects collections that are not explicitly matched', async () => {
    await assertFails(getDoc(doc(aliceDb(), 'suggestions', 'anything')))
    await assertFails(setDoc(doc(aliceDb(), 'tasteProfiles', ALICE), { x: 1 }))
  })
})

describe('record and member shape limits', () => {
  const appRecord = () => ({
    ...buildNewRecord(
      {
        artist: 'Joni Mitchell',
        title: 'Blue',
        year: 1971,
        ownerMemberId: 'member-1',
        notes: null,
        coverUrl: 'https://example.com/blue.jpg',
      },
      { label: 'Reprise', condition: 'VG+', genres: ['Folk'], discogsReleaseId: '123' },
    ),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  it('accepts a record exactly as the app writes it, and an edit to it', async () => {
    const ref = doc(aliceDb(), 'accounts', ALICE, 'records', 'blue')
    await assertSucceeds(setDoc(ref, appRecord()))
    await assertSucceeds(
      updateDoc(ref, { title: 'Blue (Remastered)', updatedAt: serverTimestamp() }),
    )
  })

  it('rejects unknown fields', async () => {
    await assertFails(
      setDoc(doc(aliceDb(), 'accounts', ALICE, 'records', 'junk'), { ...appRecord(), junk: 'x' }),
    )
  })

  it('rejects oversized text', async () => {
    await assertFails(
      setDoc(doc(aliceDb(), 'accounts', ALICE, 'records', 'big'), {
        ...appRecord(),
        notes: 'x'.repeat(5000),
      }),
    )
  })

  it('rejects a record with no artist', async () => {
    await assertFails(
      setDoc(doc(aliceDb(), 'accounts', ALICE, 'records', 'noartist'), {
        ...appRecord(),
        artist: '',
      }),
    )
  })

  it('rejects an over-long member name', async () => {
    await assertFails(
      setDoc(doc(aliceDb(), 'accounts', ALICE, 'members', 'long'), {
        name: 'x'.repeat(100),
        color: '#e2574c',
        authUid: null,
        createdAt: serverTimestamp(),
      }),
    )
  })
})

describe('covers (ADR-066)', () => {
  const at = (id: string) => doc(aliceDb(), 'accounts', ALICE, 'records', id)
  const base = { artist: 'A', title: 'B', ownerMemberId: 'member-1' }

  it('takes a link, a photo as large as the app makes, generated art, or none', async () => {
    const good = [
      'https://example.com/a.jpg',
      'generated',
      null,
      'data:image/png;base64,AAAA',
      'data:image/webp;base64,AAAA',
      'data:image/jpeg;base64,'.padEnd(180_000, 'A'),
    ]
    for (const coverUrl of good) {
      await assertSucceeds(setDoc(at('new'), { ...base, coverUrl }))
      await assertSucceeds(updateDoc(at('record-1'), { coverUrl }))
    }
    await assertSucceeds(setDoc(at('none'), base))
  })

  it('refuses anything else', async () => {
    const bad = [
      'javascript:alert(1)',
      'http://example.com/a.jpg',
      'x',
      '',
      5,
      'data:text/html;base64,AAAA',
      'data:image/svg+xml;base64,AAAA',
      'https://'.padEnd(2049, 'a'),
      'data:image/jpeg;base64,'.padEnd(180_001, 'A'),
    ]
    for (const coverUrl of bad) {
      await assertFails(setDoc(at('new'), { ...base, coverUrl }))
      await assertFails(updateDoc(at('record-1'), { coverUrl }))
      await assertFails(
        setDoc(doc(aliceDb(), 'accounts', ALICE, 'wishlist', 'w'), {
          artist: 'A',
          title: 'B',
          coverUrl,
        }),
      )
    }
  })

  it('still lets an older record with such a cover be edited or fixed', async () => {
    await testEnv.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), 'accounts', ALICE, 'records', 'old'), {
        ...base,
        coverUrl: 'http://example.com/a.jpg',
      }),
    )
    await assertSucceeds(updateDoc(at('old'), { title: 'C' }))
    await assertFails(updateDoc(at('old'), { coverUrl: 'http://example.com/b.jpg' }))
    await assertSucceeds(updateDoc(at('old'), { coverUrl: null }))
  })
})

describe('listening summaries (T-19)', () => {
  const summary = () => ({
    ...summarize(
      parseExport([
        {
          name: 'StreamingHistory_music_0.json',
          text: JSON.stringify([
            {
              endTime: '2026-01-01 10:00',
              artistName: 'Eagles',
              trackName: 'Desperado',
              msPlayed: 200_000,
            },
          ]),
        },
        {
          name: 'YourLibrary.json',
          text: JSON.stringify({
            tracks: [{ artist: 'Eagles', album: 'Desperado', track: 'Desperado' }],
            albums: [],
          }),
        },
      ]),
    ),
    dismissed: [],
    importedAt: serverTimestamp(),
  })

  it('accepts a summary exactly as the app writes it, and a dismissal', async () => {
    const ref = doc(aliceDb(), 'accounts', ALICE, 'listening', 'member-1')
    await assertSucceeds(setDoc(ref, summary()))
    await assertSucceeds(updateDoc(ref, { dismissed: ['eagles\u0000desperado'] }))
  })

  it('keeps it private to the account', async () => {
    await assertSucceeds(
      setDoc(doc(aliceDb(), 'accounts', ALICE, 'listening', 'member-1'), summary()),
    )
    await assertFails(getDoc(doc(bobDb(), 'accounts', ALICE, 'listening', 'member-1')))
  })

  it('rejects raw play-by-play data and oversized lists', async () => {
    const ref = doc(aliceDb(), 'accounts', ALICE, 'listening', 'member-1')
    await assertFails(setDoc(ref, { ...summary(), rawPlays: [] }))
    await assertFails(
      setDoc(ref, { ...summary(), albums: Array.from({ length: 301 }, () => ({ album: 'x' })) }),
    )
  })
})

describe('turntable plays (ADR-046)', () => {
  it('logs a play and bumps the record counter, then undoes both', async () => {
    const db = aliceDb()
    const play = doc(db, 'accounts', ALICE, 'plays', 'p1')
    const record = doc(db, 'accounts', ALICE, 'records', 'record-1')
    await assertSucceeds(
      setDoc(play, { recordId: 'record-1', memberId: 'member-1', playedAt: serverTimestamp() }),
    )
    await assertSucceeds(
      updateDoc(record, { playCount: increment(1), lastPlayedAt: serverTimestamp() }),
    )
    await assertSucceeds(deleteDoc(play))
    await assertSucceeds(updateDoc(record, { playCount: increment(-1), lastPlayedAt: null }))
  })

  it('never edits a logged play, and keeps plays private', async () => {
    const play = doc(aliceDb(), 'accounts', ALICE, 'plays', 'p1')
    await assertSucceeds(
      setDoc(play, { recordId: 'record-1', memberId: 'member-1', playedAt: serverTimestamp() }),
    )
    await assertFails(updateDoc(play, { recordId: 'other' }))
    await assertFails(getDoc(doc(bobDb(), 'accounts', ALICE, 'plays', 'p1')))
  })

  it('rejects junk plays and a negative counter', async () => {
    const db = aliceDb()
    await assertFails(
      setDoc(doc(db, 'accounts', ALICE, 'plays', 'p2'), {
        recordId: 'record-1',
        memberId: 'member-1',
        playedAt: serverTimestamp(),
        extra: 'x'.repeat(100),
      }),
    )
    await assertFails(
      updateDoc(doc(db, 'accounts', ALICE, 'records', 'record-1'), { playCount: -1 }),
    )
  })
})

describe('tracklists (ADR-047)', () => {
  it('saves a tracklist on a record, and refuses an absurdly long one', async () => {
    const ref = doc(aliceDb(), 'accounts', ALICE, 'records', 'record-1')
    const track = { pos: 'A1', title: 'Purple Haze', artist: 'Jimi Hendrix', ms: 171000 }
    await assertSucceeds(updateDoc(ref, { tracks: [track], updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ref, { tracks: Array.from({ length: 151 }, () => track) }))
  })

  it('stores a wantlist item, and refuses junk or a stranger (ADR-057)', async () => {
    const want = {
      artist: 'The Lanterns',
      title: 'Night Garden',
      year: 2016,
      format: 'vinyl',
      coverUrl: null,
      label: 'Porch Light PL 003',
      catalogNo: 'PL 003',
      discogsReleaseId: '77',
      discogsMasterId: null,
      variant: 'Green',
      addedBy: 'member-1',
      createdAt: serverTimestamp(),
    }
    const at = (db: ReturnType<typeof aliceDb>, id: string) =>
      doc(db, 'accounts', ALICE, 'wishlist', id)
    await assertSucceeds(setDoc(at(aliceDb(), 'w2'), want))
    await assertSucceeds(deleteDoc(at(aliceDb(), 'w2')))
    await assertFails(setDoc(at(bobDb(), 'w3'), want))
    await assertFails(setDoc(at(aliceDb(), 'w4'), { ...want, junk: 'x' }))
    await assertFails(setDoc(at(aliceDb(), 'w5'), { ...want, title: '' }))
    await assertFails(setDoc(at(aliceDb(), 'w6'), { ...want, coverUrl: 'x'.repeat(3000) }))
  })

  it('stores a pressing year, and refuses one that is not a year (ADR-055)', async () => {
    const ref = doc(aliceDb(), 'accounts', ALICE, 'records', 'record-1')
    await assertSucceeds(updateDoc(ref, { year: 1972, pressYear: 2016 }))
    await assertSucceeds(updateDoc(ref, { pressYear: null }))
    await assertFails(updateDoc(ref, { pressYear: '2016' }))
    await assertFails(updateDoc(ref, { pressYear: 20160 }))
  })

  it('stores an edition and its details, and refuses unknown editions (ADR-049)', async () => {
    const ref = doc(aliceDb(), 'accounts', ALICE, 'records', 'record-1')
    const t = serverTimestamp()
    await assertSucceeds(
      updateDoc(ref, { edition: 'exclusive', variant: 'Shop exclusive, green', updatedAt: t }),
    )
    await assertSucceeds(updateDoc(ref, { edition: 'live', variant: null, updatedAt: t }))
    await assertFails(updateDoc(ref, { edition: 'signed', updatedAt: t }))
    await assertFails(updateDoc(ref, { variant: 'x'.repeat(201), updatedAt: t }))
  })
})

describe('sharing one collection (ADR-048)', () => {
  const google = (uid: string) =>
    testEnv.authenticatedContext(uid, { firebase: { sign_in_provider: 'google.com' } }).firestore()
  const anonymous = (uid: string) =>
    testEnv.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore()
  const CODE = 'abcdefghjkmnpqrstuvwxyz2'

  const invite = (days = 7) => ({
    memberId: 'member-1',
    memberName: 'First member',
    fromName: 'Alice',
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + days * 86_400_000),
  })

  async function join(db: ReturnType<typeof google>, code = CODE) {
    const batch = writeBatch(db)
    batch.set(doc(db, 'accounts', ALICE, 'access', BOB), {
      inviteCode: code,
      memberId: 'member-1',
      name: 'Bob',
      joinedAt: serverTimestamp(),
    })
    batch.set(doc(db, 'users', BOB), { accountId: ALICE, joinedAt: serverTimestamp() })
    batch.delete(doc(db, 'accounts', ALICE, 'invites', code))
    return batch.commit()
  }

  it('the owner invites; the invitee joins once and can then use the shared shelf', async () => {
    await assertSucceeds(setDoc(doc(aliceDb(), 'accounts', ALICE, 'invites', CODE), invite()))
    // Before joining: nothing.
    await assertFails(getDoc(doc(google(BOB), 'accounts', ALICE, 'records', 'record-1')))
    // The invitee can read the one invite they hold a code for, but not list them.
    await assertSucceeds(getDoc(doc(google(BOB), 'accounts', ALICE, 'invites', CODE)))
    await assertFails(getDocs(collection(google(BOB), 'accounts', ALICE, 'invites')))

    await assertSucceeds(join(google(BOB)))
    await assertSucceeds(getDoc(doc(google(BOB), 'accounts', ALICE, 'records', 'record-1')))
    await assertSucceeds(
      setDoc(doc(google(BOB), 'accounts', ALICE, 'plays', 'p1'), {
        recordId: 'record-1',
        memberId: 'member-1',
        playedAt: serverTimestamp(),
      }),
    )
    // The link is used up.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      expect(
        (await getDoc(doc(ctx.firestore(), 'accounts', ALICE, 'invites', CODE))).exists(),
      ).toBe(false)
    })
  })

  it('refuses joining without a live invite, with an expired one, or anonymously', async () => {
    await assertFails(join(google(BOB))) // no invite at all
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'accounts', ALICE, 'invites', CODE), {
        ...invite(-1),
        createdAt: new Date(),
      })
    })
    await assertFails(join(google(BOB))) // expired
    await assertFails(join(anonymous(BOB) as never)) // silent accounts can't join
  })

  it('only the owner creates invites, and nobody grants themselves access', async () => {
    await assertFails(setDoc(doc(google(BOB), 'accounts', ALICE, 'invites', CODE), invite()))
    await assertFails(
      setDoc(doc(google(BOB), 'accounts', ALICE, 'access', BOB), {
        inviteCode: 'made-up-code-made-up-code',
        memberId: 'member-1',
        name: 'Bob',
        joinedAt: serverTimestamp(),
      }),
    )
  })

  it('the owner can remove a member, and then they lose access', async () => {
    await assertSucceeds(setDoc(doc(aliceDb(), 'accounts', ALICE, 'invites', CODE), invite()))
    await assertSucceeds(join(google(BOB)))
    await assertSucceeds(deleteDoc(doc(aliceDb(), 'accounts', ALICE, 'access', BOB)))
    await assertFails(getDoc(doc(google(BOB), 'accounts', ALICE, 'records', 'record-1')))
  })

  it('a joined member cannot edit the account or invite others', async () => {
    await assertSucceeds(setDoc(doc(aliceDb(), 'accounts', ALICE, 'invites', CODE), invite()))
    await assertSucceeds(join(google(BOB)))
    await assertFails(updateDoc(doc(google(BOB), 'accounts', ALICE), { name: 'Mine now' }))
    await assertFails(
      setDoc(doc(google(BOB), 'accounts', ALICE, 'invites', 'zzzzzzzzzzzzzzzzzzzzzzzz'), invite()),
    )
  })

  it('a link is used up by joining, whatever the client does (ADR-066)', async () => {
    await assertSucceeds(setDoc(doc(aliceDb(), 'accounts', ALICE, 'invites', CODE), invite()))
    await assertFails(
      setDoc(doc(google(BOB), 'accounts', ALICE, 'access', BOB), {
        inviteCode: CODE,
        memberId: 'member-1',
        name: 'Bob',
        joinedAt: serverTimestamp(),
      }),
    )
    await assertSucceeds(join(google(BOB)))
  })

  it('someone who joined changes only their own label (ADR-066)', async () => {
    await testEnv.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), 'accounts', ALICE, 'members', 'member-2'), {
        name: 'Alice',
        color: '#3d8fd1',
        authUid: null,
        createdAt: new Date(),
      }),
    )
    await assertSucceeds(setDoc(doc(aliceDb(), 'accounts', ALICE, 'invites', CODE), invite()))
    await assertSucceeds(join(google(BOB)))
    const label = (id: string) => doc(google(BOB), 'accounts', ALICE, 'members', id)
    await assertSucceeds(updateDoc(label('member-1'), { authUid: BOB }))
    await assertSucceeds(updateDoc(label('member-1'), { name: 'Bobby', color: '#e8a33d' }))
    await assertFails(updateDoc(label('member-1'), { authUid: 'someone-else' }))
    await assertFails(updateDoc(label('member-1'), { createdAt: new Date() }))
    await assertFails(updateDoc(label('member-2'), { name: 'Renamed' }))
    await assertFails(updateDoc(label('member-2'), { authUid: BOB }))
    await assertFails(deleteDoc(label('member-2')))
    await assertFails(setDoc(label('member-3'), { name: 'New', color: '#e8a33d', authUid: null }))
    // Leaving: they sign themselves off the label. The owner may change any.
    await assertSucceeds(updateDoc(label('member-1'), { authUid: null }))
    await assertSucceeds(
      updateDoc(doc(aliceDb(), 'accounts', ALICE, 'members', 'member-1'), { name: 'Bob' }),
    )
  })

  it('a pointer needs real access, and goes when the owner removes someone (ADR-066)', async () => {
    const pointer = (db: ReturnType<typeof google>) => doc(db, 'users', BOB)
    await assertFails(
      setDoc(pointer(google(BOB)), { accountId: ALICE, joinedAt: serverTimestamp() }),
    )
    await assertSucceeds(setDoc(doc(aliceDb(), 'accounts', ALICE, 'invites', CODE), invite()))
    await assertSucceeds(join(google(BOB)))
    await assertFails(deleteDoc(pointer(google('carol-uid'))))
    await assertSucceeds(deleteDoc(doc(aliceDb(), 'accounts', ALICE, 'access', BOB)))
    await assertSucceeds(deleteDoc(pointer(aliceDb())))
  })

  it('connected services are private to the person, even from the shelf owner (ADR-071)', async () => {
    const services = (db: ReturnType<typeof google>) => doc(db, 'users', BOB, 'private', 'services')
    const mine = {
      discogsToken: 'x'.repeat(40),
      discogsUsername: 'bob',
      updatedAt: serverTimestamp(),
    }
    await assertSucceeds(setDoc(doc(aliceDb(), 'accounts', ALICE, 'invites', CODE), invite()))
    await assertSucceeds(join(google(BOB)))
    await assertSucceeds(setDoc(services(google(BOB)), mine))
    await assertSucceeds(getDoc(services(google(BOB))))
    for (const other of [aliceDb(), google('carol-uid')]) {
      await assertFails(getDoc(services(other)))
      await assertFails(setDoc(services(other), mine))
      await assertFails(deleteDoc(services(other)))
    }
    await assertFails(getDocs(collection(aliceDb(), 'users', BOB, 'private')))
    await assertFails(setDoc(services(google(BOB)), { ...mine, junk: 'x' }))
    await assertFails(setDoc(services(google(BOB)), { ...mine, discogsToken: 'x'.repeat(101) }))
    await assertFails(setDoc(doc(google(BOB), 'users', BOB, 'private', 'other'), mine))
    await assertSucceeds(deleteDoc(services(google(BOB))))
  })
})
