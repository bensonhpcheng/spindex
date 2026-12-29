import {
  EDITION_LABELS,
  GOLDMINE_GRADES,
  parseEdition,
  findDuplicates,
  matchKey,
  normalize,
  parseFormat,
  validateRecord,
} from './records'
import type { CollectionRecord, Format, Grade, ImportExtras, RecordInput } from './records'
import type { Member } from './types'
import { EXAMPLE_NOTE } from './sheetTemplate'

/**
 * Import from the owner's existing Google Sheet log (ADR-040). The sheet is
 * exported as CSV (File → Download → .csv) or copied and pasted (tab-separated).
 * Parsing happens entirely on the device; nothing is uploaded.
 */

/** RFC 4180 CSV, or TSV when pasted straight from Google Sheets. */
export function parseDelimited(text: string): string[][] {
  const clean = text.replace(/^﻿/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const sep = firstLine.includes('\t') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        field += ch
      }
    } else if (ch === '"' && field === '') {
      quoted = true
    } else if (ch === sep) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''))
}

type Column =
  | 'artist'
  | 'title'
  | 'year'
  | 'pressYear'
  | 'label'
  | 'pressing'
  | 'genre'
  | 'condition'
  | 'notes'
  | 'discogs'
  | 'format'
  | 'owner'
  | 'edition'
  | 'variant'

/** Mirrors firestore.rules validRecord: label ≤ 300, genres ≤ 20. */
export const MAX_LABEL = 300
export const MAX_GENRES = 20

/** Header aliases, matched after normalize(). First match wins. */
const HEADER_ALIASES: Record<Column, RegExp> = {
  artist: /^(artist|band|artist\/band|artist \/ band)$/,
  title: /^(album|title|album title|album name|record)$/,
  pressYear: /^(pressing year|press year|pressed|year pressed|reissue year)$/,
  year: /^(year|release year|released)$/,
  label: /^(label|label \/ catalog #|label\/catalog #|catalog|catalog #|label \/ catalog)$/,
  pressing: /^(country|pressing|country\/pressing info|country \/ pressing info|pressing info)$/,
  genre: /^(genre|genre\/sub-genre|genre \/ sub-genre)$/,
  condition: /^(condition|grade)$/,
  notes: /^(notes|personal notes|note)$/,
  discogs: /^(discogs|discogs url|discogs link)$/,
  format: /^(format|media|medium|type)$/,
  owner: /^(owner|whose|belongs to|owned by)$/,
  edition: /^(edition|version|release type|edition type)$/,
  variant:
    /^(edition details|variant|exclusive|exclusive \/ variant|variant details|colour|color)$/,
}

export function mapHeaders(header: string[]): Partial<Record<Column, number>> {
  const map: Partial<Record<Column, number>> = {}
  header.forEach((raw, index) => {
    const h = normalize(raw)
    for (const [column, pattern] of Object.entries(HEADER_ALIASES) as [Column, RegExp][]) {
      if (map[column] === undefined && pattern.test(h)) {
        map[column] = index
        break
      }
    }
  })
  return map
}

export interface ImportRow {
  /** Row number in the sheet (header = 1), for error messages. */
  line: number
  input: RecordInput | null
  extras: ImportExtras
  /** Raw note from the sheet, used to suggest an owner. */
  note: string
  error: string | null
  /**
   * Already in the collection — unticked by default so re-importing the same
   * sheet is safe. Repeats *within* the sheet are kept: two copies of one album
   * (an original and a reissue) are both real records.
   */
  duplicate: boolean
  /**
   * ADR-049: cells the database can't store as written. The row still imports
   * (the cell is left blank); the preview says which and why.
   */
  warnings: string[]
}

function parseGrade(raw: string): Grade | null {
  const value = raw.trim().toUpperCase().replace(/\s+/g, '')
  const aliases: Record<string, Grade> = {
    MINT: 'M',
    NEARMINT: 'NM',
    'VERYGOOD+': 'VG+',
    VERYGOOD: 'VG',
    GOOD: 'G',
    POOR: 'P',
  }
  if ((GOLDMINE_GRADES as readonly string[]).includes(value)) return value as Grade
  return aliases[value] ?? null
}

function discogsId(url: string): string | null {
  return url.match(/discogs\.com\/(?:[^/]+\/)?release\/(\d+)/)?.[1] ?? null
}

/**
 * Suggest an owner from the sheet's note: if the note mentions another
 * member by name ("Sam Dad", "Sams parents gift"), it is theirs; otherwise
 * it belongs to the default member. Always editable in the preview.
 */
export function suggestOwner(note: string, members: Member[], defaultMemberId: string): string {
  const words = matchKey(note)
  for (const m of members) {
    if (m.id === defaultMemberId) continue
    const name = matchKey(m.name)
    if (name && new RegExp(`(^| )${name}s?( |$)`).test(words)) return m.id
  }
  return defaultMemberId
}

export function buildImportRows(
  /** CSV/TSV text, or rows already read from an .xlsx file. */
  text: string | string[][],
  existing: readonly (Pick<CollectionRecord, 'artist' | 'title'> & { format?: Format })[],
  members: Member[],
  defaultMemberId: string,
): { rows: ImportRow[]; error: string | null } {
  const table = typeof text === 'string' ? parseDelimited(text) : text
  if (table.length < 2) return { rows: [], error: 'That file has no records in it.' }
  const cols = mapHeaders(table[0])
  if (cols.artist === undefined || cols.title === undefined) {
    return {
      rows: [],
      error: 'Couldn’t find an Artist column and an Album/Title column in the first row.',
    }
  }

  const rows = table
    .slice(1)
    .map((cells, i) => ({ cells, i }))
    // The template's example rows (ADR-048) and blank lines never become records.
    .filter(({ cells }) => cells.some((c) => c.trim()))
    .filter(
      ({ cells }) =>
        cols.notes === undefined || !(cells[cols.notes] ?? '').startsWith(EXAMPLE_NOTE),
    )
    .map(({ cells, i }): ImportRow => {
      const get = (c: Column) => (cols[c] === undefined ? '' : (cells[cols[c]!] ?? '').trim())
      const note = get('notes')
      const pressing = get('pressing')
      const notes = [note, pressing && `Pressing: ${pressing}`].filter(Boolean).join(' · ')
      const yearRaw = get('year').match(/\d{4}/)?.[0] ?? ''
      const warnings: string[] = []
      const ownerCell = get('owner')
      const ownerMatch = ownerCell
        ? members.find((m) => matchKey(m.name) === matchKey(ownerCell))
        : undefined
      if (ownerCell && !ownerMatch)
        warnings.push(`Owner “${ownerCell}” isn’t an owner label yet — add it, or pick one below.`)
      if (get('year') && !yearRaw)
        warnings.push(`Year “${get('year')}” isn’t a 4-digit year — left blank.`)
      const pressYearRaw = get('pressYear').match(/\d{4}/)?.[0] ?? ''
      if (get('pressYear') && !pressYearRaw)
        warnings.push(`Pressing year “${get('pressYear')}” isn’t a 4-digit year — left blank.`)
      const formatCell = get('format')
      if (
        formatCell &&
        !/vinyl|\blp\b|\bep\b|record|\b(7|10|12)("|”|in| inch)|\bcd\b|compact|cassette|tape/i.test(
          formatCell,
        )
      )
        warnings.push(`Format “${formatCell}” should be Vinyl or CD — read as Vinyl.`)
      const editionCell = get('edition')
      const variant = get('variant')
      let edition = parseEdition(editionCell)
      if (edition === null) {
        warnings.push(
          `Edition “${editionCell}” should be one of: ${Object.values(EDITION_LABELS).join(', ')} — read as Standard.`,
        )
        edition = 'standard'
      }
      // A blank Edition with "Rough Trade exclusive" in the details is an exclusive.
      if (!editionCell && variant) edition = parseEdition(variant) ?? 'standard'
      if (get('condition') && !parseGrade(get('condition')))
        warnings.push(
          `Condition “${get('condition')}” should be ${GOLDMINE_GRADES.join(', ')} — left blank.`,
        )
      if (get('discogs') && !discogsId(get('discogs')))
        warnings.push('Discogs URL should be a discogs.com/release/… link — left blank.')

      const result = validateRecord({
        artist: get('artist'),
        title: get('title'),
        year: yearRaw,
        pressYear: pressYearRaw,
        // An Owner column naming a member wins; otherwise the note suggests one (ADR-040).
        ownerMemberId: ownerMatch?.id ?? suggestOwner(note, members, defaultMemberId),
        notes,
        // A Format column wins; otherwise "CD" in the title or note marks a CD.
        format: parseFormat(get('format') || `${get('title')} ${note}`),
        edition,
        variant,
      })
      const genre = get('genre')
      const label = get('label').replace(/\s+/g, ' ')
      if (label.length > MAX_LABEL)
        warnings.push(`Label is over ${MAX_LABEL} characters — shortened.`)
      const extras: ImportExtras = {
        label: label.slice(0, MAX_LABEL) || null,
        condition: parseGrade(get('condition')),
        genres: genre
          ? genre
              .split(/[/,]/)
              .map((g) => g.trim())
              .filter(Boolean)
              .slice(0, MAX_GENRES)
          : null,
        discogsReleaseId: discogsId(get('discogs')),
      }

      if (!result.ok) {
        return {
          line: i + 2,
          input: null,
          extras,
          note,
          duplicate: false,
          warnings,
          error: Object.values(result.errors)[0] ?? 'Invalid row',
        }
      }
      // Owning the vinyl doesn't make the CD a duplicate: same album *and* format.
      const duplicate = findDuplicates(existing, result.input.artist, result.input.title).some(
        (r) => (r.format ?? 'vinyl') === (result.input.format ?? 'vinyl'),
      )
      return { line: i + 2, input: result.input, extras, note, duplicate, warnings, error: null }
    })
  return { rows, error: null }
}
