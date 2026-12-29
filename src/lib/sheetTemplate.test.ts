import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { shelfXlsx, templateColumns, templateCsv, templateXlsx } from './sheetTemplate'
import { buildImportRows, mapHeaders } from './importSheet'
import { readXlsx } from './readXlsx'
import {
  EDITIONS,
  GOLDMINE_GRADES,
  MAX_NOTES,
  MAX_TEXT,
  MAX_VARIANT,
  parseEdition,
  parseFormat,
} from './records'

const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8')
const members = [
  { id: 'a', name: 'Sam', color: '', authUid: null, createdAt: null },
  { id: 'b', name: 'Robin', color: '', authUid: null, createdAt: null },
] as never

/**
 * ADR-049: the template, the importer and firestore.rules must agree, so a
 * sheet filled in by the template's own rules always imports cleanly.
 */
describe('template ↔ importer ↔ database rules', () => {
  const cols = templateColumns(['Sam', 'Robin'])

  it('every template column is one the importer reads', () => {
    expect(Object.keys(mapHeaders(cols.map((c) => c.header)))).toHaveLength(cols.length)
  })

  it('every dropdown value imports as a value the database accepts', () => {
    const byHeader = Object.fromEntries(cols.map((c) => [c.header, c]))
    expect(byHeader['Format'].values!.map((v) => parseFormat(v))).toEqual(['vinyl', 'cd'])
    expect(byHeader['Edition'].values!.map((v) => parseEdition(v))).toEqual([...EDITIONS])
    expect(byHeader['Condition'].values).toEqual([...GOLDMINE_GRADES])
    expect(byHeader['Owner'].values).toEqual(['Sam', 'Robin'])
  })

  it('length limits and allowed values match firestore.rules', () => {
    const max = (h: string) => cols.find((c) => c.header === h)!.max
    expect(rules).toContain(`str(d.artist, ${max('Artist')})`)
    expect(rules).toContain(`str(d.title, ${max('Album Title')})`)
    expect(rules).toContain(`optStr(d, 'notes', ${max('Personal Notes')})`)
    expect(rules).toContain(`optStr(d, 'variant', ${max('Edition Details')})`)
    expect(rules).toContain(`optStr(d, 'label', ${max('Label / Catalog #')})`)
    expect([MAX_TEXT, MAX_NOTES, MAX_VARIANT]).toEqual([200, 2000, 200])
    expect(rules).toContain(`d.edition in [${EDITIONS.map((e) => `'${e}'`).join(', ')}]`)
    expect(rules).toContain(`[${GOLDMINE_GRADES.map((g) => `'${g}'`).join(', ')}]`)
  })

  it('a sheet filled in with the examples imports with no errors or warnings', () => {
    const header = cols.map((c) => c.header)
    const rows = [0, 1].map((i) => cols.map((c) => c.example[i]))
    const { rows: out, error } = buildImportRows([header, ...rows], [], members, 'a')
    expect(error).toBeNull()
    expect(out.map((r) => [r.error, r.warnings])).toEqual([
      [null, []],
      [null, []],
    ])
    expect(out[1].input).toMatchObject({
      artist: 'Various Artists',
      format: 'cd',
      edition: 'live',
      variant: 'Recorded live, August 1969',
      year: 1970,
      pressYear: 2009,
      ownerMemberId: 'b',
    })
  })

  it('says so when a pressing year is not a year', () => {
    const csv = 'Artist,Album Title,Release Year,Pressing Year\nEagles,Desperado,1973,repress\n'
    const [row] = buildImportRows(csv, [], members, 'a').rows
    expect(row.input).toMatchObject({ year: 1973 })
    expect(row.input).not.toHaveProperty('pressYear')
    expect(row.warnings).toEqual([expect.stringMatching(/Pressing year “repress”/)])
  })

  it('flags cells the database would reject instead of dropping them silently', () => {
    const csv =
      'Artist,Album Title,Release Year,Format,Edition,Owner,Condition\n' +
      'Eagles,Desperado,seventies,Minidisc,Signed,Pat,Great\n'
    const [row] = buildImportRows(csv, [], members, 'a').rows
    expect(row.input).toBeTruthy()
    expect(row.warnings).toHaveLength(5)
    expect(row.warnings.join(' ')).toMatch(/Year.*Format.*Edition.*Condition/s)
  })
})

describe('the Excel template file', () => {
  const file = templateXlsx(['Sam', 'Robin'])

  it('reads back with the same headers, and nothing else to delete', () => {
    const table = readXlsx(file)
    expect(table[0]).toEqual(templateColumns().map((c) => c.header))
    expect(table).toHaveLength(1)
  })

  it('carries dropdowns and limits, plus a How to fill in sheet', () => {
    const parts = unzipSync(file)
    const sheet = strFromU8(parts['xl/worksheets/sheet1.xml'])
    expect(sheet).toContain('<formula1>"Vinyl,CD"</formula1>')
    expect(sheet).toContain('<formula1>"Sam,Robin"</formula1>')
    expect(sheet).toContain('type="whole"')
    expect(sheet).toContain('type="textLength"')
    expect(strFromU8(parts['xl/workbook.xml'])).toContain('How to fill in')
  })

  it('the CSV has the same headers', () => {
    expect(templateCsv().split(',')).toHaveLength(templateColumns().length)
  })
})

it('a downloaded shelf imports again just as it was (ADR-068)', () => {
  const at = { toDate: () => new Date('2026-01-02T03:04:05Z') }
  const shelf = [
    {
      id: '1',
      artist: 'Café & <Sons>',
      title: 'Line one, "two"',
      year: 1971,
      pressYear: 2009,
      format: 'cd',
      edition: 'exclusive',
      variant: 'Green\u0001 wax',
      ownerMemberId: 'b',
      label: 'Night MS 1',
      genres: ['Folk', 'Jazz'],
      condition: 'VG+',
      notes: 'First line\nsecond line',
      discogsReleaseId: '123',
      playCount: 3,
      createdAt: at,
      tracks: [{ pos: 'A1', title: 'Opening', artist: null, ms: null }],
    },
    { id: '2', artist: 'Harbor', title: 'Tides', year: null, ownerMemberId: 'a', createdAt: null },
  ]
  const file = shelfXlsx(shelf as never, members, [{ artist: 'X', title: 'Y' }] as never)
  const { rows, error } = buildImportRows(readXlsx(file), [], members, 'a')
  expect(error).toBeNull()
  expect(rows.map((r) => [r.error, r.warnings])).toEqual([
    [null, []],
    [null, []],
  ])
  expect(rows[0].input).toMatchObject({
    artist: 'Café & <Sons>',
    title: 'Line one, "two"',
    year: 1971,
    pressYear: 2009,
    format: 'cd',
    edition: 'exclusive',
    variant: 'Green wax',
    ownerMemberId: 'b',
    notes: 'First line\nsecond line',
  })
  expect(rows[0].extras).toMatchObject({
    label: 'Night MS 1',
    genres: ['Folk', 'Jazz'],
    condition: 'VG+',
    discogsReleaseId: '123',
  })
  expect(rows[1].input).toMatchObject({ format: 'vinyl', edition: 'standard', year: null })
})
