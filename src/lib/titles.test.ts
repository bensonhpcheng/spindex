import { expect, it } from 'vitest'
import { pickBest } from './covers'
import { suggestOwner } from './importSheet'
import { bestTitle, detectEdition, parseEdition, titleFit } from './records'
import { fromItunes } from './tracklist'

it('tells a sequel from the same album typed in short (ADR-063)', () => {
  expect(titleFit('Night Garden (Deluxe Edition)', 'Night Garden')).toBe(3)
  expect(titleFit('Night Garden 50th Anniversary', 'Night Garden')).toBe(2)
  expect(titleFit('Night Garden and Other Stories', 'Night Garden')).toBe(1)
  for (const other of ['II', 'Vol. 2', '1967-1970', 'Live at the Hall', 'Part Two'])
    expect(titleFit(`Night Garden ${other}`, 'Night Garden')).toBe(0)
  expect(titleFit('Bad Animals', 'Bad')).toBe(0)
  // Typed longer than the catalogue has it: a different album, not shorthand.
  for (const other of ['Sessions', 'Disk 2', 'and Other Stories'])
    expect(titleFit('Night Garden', `Night Garden ${other}`)).toBe(0)
  expect(titleFit('Night Garden', 'Night Garden Deluxe Edition')).toBe(2)
  expect(bestTitle(['Tides of Home', 'Tides'], 'Tides', (t) => t)).toBe('Tides')
})

it('never takes a sequel’s tracks or cover', async () => {
  const f = async () =>
    new Response(
      JSON.stringify({
        results: [{ collectionId: 1, collectionName: 'Night Garden II', artistName: 'Lanterns' }],
      }),
    )
  expect(await fromItunes('Lanterns', 'Night Garden', f as typeof fetch)).toBeNull()
  const sequel = { artist: 'Lanterns', title: 'Night Garden II', coverUrl: 'https://x/2.jpg' }
  expect(pickBest([sequel as never], 'Lanterns', 'Night Garden')).toBeNull()
})

it('reads editions as words, not letters', () => {
  expect(parseEdition('Olive green')).toBeNull()
  expect(parseEdition('Restored sleeve')).toBeNull()
  expect(parseEdition('Unlimited')).toBeNull()
  expect(parseEdition('Record store exclusive')).toBe('exclusive')
  expect(parseEdition('Live')).toBe('live')
  expect(detectEdition('Nonexclusively Yours')).toBe('standard')
})

it('gives a note to a person only when it names them', () => {
  const people = [
    { id: 'a', name: 'Robin' },
    { id: 'b', name: 'Sam' },
  ] as never
  expect(suggestOwner('samurai soundtrack', people, 'a')).toBe('a')
  expect(suggestOwner('Sams parents gift', people, 'a')).toBe('b')
  expect(suggestOwner('from Sam', people, 'a')).toBe('b')
})
