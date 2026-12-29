import { zipSync, strToU8 } from 'fflate'
import { discogsUrl } from './discogs'
import {
  EDITION_LABELS,
  FORMAT_LABELS,
  GOLDMINE_GRADES,
  MAX_NOTES,
  MAX_TEXT,
  MAX_VARIANT,
} from './records'
import type { CollectionRecord } from './records'
import type { Member } from './types'
import type { Want } from './wants'

/**
 * The blank collection spreadsheet (ADR-048/049). ONE column spec drives the
 * Excel file's headers, dropdowns and length limits, its instructions sheet,
 * and the CSV. Tests check every header against the importer and every limit
 * against firestore.rules, so a sheet filled in by these rules imports cleanly.
 */

export interface ColumnSpec {
  header: string
  required: boolean
  help: string
  /** Allowed values: an Excel dropdown. */
  values?: readonly string[]
  /** Longest text the database accepts. */
  max?: number
  /** Whole number range (years). */
  range?: [number, number]
  width: number
  example: [string, string]
}

const MAX_LABEL = 300
const FIRST_YEAR = 1888

export function templateColumns(
  ownerNames: readonly string[] = [],
  year = new Date().getFullYear(),
): ColumnSpec[] {
  return [
    {
      header: 'Artist',
      required: true,
      help: 'Who made it. Write “Various Artists” for compilations and soundtracks.',
      max: MAX_TEXT,
      width: 26,
      example: ['Joni Mitchell', 'Various Artists'],
    },
    {
      header: 'Album Title',
      required: true,
      help: 'The album’s name as printed. Keep edition words (“Live at…”) if they are part of it.',
      max: MAX_TEXT,
      width: 32,
      example: ['Blue', 'Woodstock'],
    },
    {
      header: 'Release Year',
      required: false,
      help: `When the album first came out: four digits, ${FIRST_YEAR}–${year + 1}. Blank if unknown.`,
      range: [FIRST_YEAR, year + 1],
      width: 13,
      example: ['1971', '1970'],
    },
    {
      header: 'Pressing Year',
      required: false,
      help: 'When your copy was made, if you know it (often later than the release). Blank if unknown.',
      range: [FIRST_YEAR, year + 1],
      width: 13,
      example: ['', '2009'],
    },
    {
      header: 'Format',
      required: false,
      help: 'Vinyl or CD. Blank means Vinyl.',
      values: ['Vinyl', 'CD'],
      width: 10,
      example: ['Vinyl', 'CD'],
    },
    {
      header: 'Edition',
      required: false,
      help: 'Which version this copy is. Blank means Standard.',
      values: Object.values(EDITION_LABELS),
      width: 18,
      example: ['Standard', 'Live album'],
    },
    {
      header: 'Edition Details',
      required: false,
      help: 'Shop, colour, numbering or venue — e.g. “Rough Trade exclusive, green vinyl”.',
      max: MAX_VARIANT,
      width: 34,
      example: ['', 'Recorded live, August 1969'],
    },
    {
      header: 'Owner',
      required: false,
      help: ownerNames.length
        ? `Whose record it is: ${ownerNames.join(' or ')}. Blank means the person importing.`
        : 'Whose record it is — must match an owner name in Spindex Settings. Blank means you.',
      values: ownerNames.length ? ownerNames : undefined,
      max: 40,
      width: 14,
      example: [ownerNames[0] ?? '', ownerNames[1] ?? ''],
    },
    {
      header: 'Label / Catalog #',
      required: false,
      help: 'Record label and catalogue number, e.g. “Reprise MS 2038”.',
      max: MAX_LABEL,
      width: 24,
      example: ['Reprise MS 2038', 'Cotillion SD 3-500'],
    },
    {
      header: 'Country / Pressing Info',
      required: false,
      help: 'Where and when it was pressed, e.g. “US, 1971 first press”. Saved into the notes.',
      max: 300,
      width: 24,
      example: ['US, first press', 'US'],
    },
    {
      header: 'Genre',
      required: false,
      help: 'Several? Separate with / or , (up to 20).',
      max: 300,
      width: 16,
      example: ['Folk', 'Rock'],
    },
    {
      header: 'Condition',
      required: false,
      help: `Goldmine grade: ${GOLDMINE_GRADES.join(', ')} (Mint → Poor).`,
      values: GOLDMINE_GRADES,
      width: 11,
      example: ['VG+', 'NM'],
    },
    {
      header: 'Personal Notes',
      required: false,
      help: `Anything — where you bought it, who gave it. Up to ${MAX_NOTES} characters.`,
      max: MAX_NOTES,
      width: 36,
      example: ['Found at a stoop sale', 'Gift from Dad'],
    },
    {
      header: 'Discogs URL',
      required: false,
      help: 'A discogs.com/release/… link, if you have one.',
      max: 300,
      width: 30,
      example: ['', ''],
    },
  ]
}

// ── CSV ──────────────────────────────────────────────────────────────────────

/** Rows starting with this note are skipped on import (older CSV templates). */
export const EXAMPLE_NOTE = 'EXAMPLE – delete this row'

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** Headers only: nothing to delete before filling it in. */
export function templateCsv(ownerNames: readonly string[] = []): string {
  return templateColumns(ownerNames)
    .map((c) => csvCell(c.header))
    .join(',')
}

// ── Excel (.xlsx) ────────────────────────────────────────────────────────────

const ROWS = 2000 // validation applies to this many rows

const esc = (s: string) =>
  s
    // Excel refuses the whole file over one of these.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const colName = (i: number) => {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

const cellXml = (ref: string, text: string, style = 0) =>
  text === ''
    ? ''
    : `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${esc(text)}</t></is></c>`

function rowXml(r: number, cells: string[], style = 0, height?: number) {
  return `<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells
    .map((v, i) => cellXml(`${colName(i)}${r}`, v, style))
    .join('')}</row>`
}

function dataSheet(cols: ColumnSpec[], rows: string[][] = []): string {
  const validations = cols
    .map((c, i) => {
      const ref = `${colName(i)}2:${colName(i)}${ROWS}`
      const msg = (title: string, text: string) =>
        ` showErrorMessage="1" showInputMessage="1" errorTitle="${esc(title)}" error="${esc(text)}" promptTitle="${esc(c.header)}" prompt="${esc(c.help.slice(0, 250))}"`
      if (c.values) {
        const list = c.values.map((v) => v.replace(/[",]/g, '')).join(',')
        return `<dataValidation type="list" allowBlank="1" sqref="${ref}"${msg(c.header, `Choose one of: ${c.values.join(', ')}`)}><formula1>"${esc(list)}"</formula1></dataValidation>`
      }
      if (c.range) {
        return `<dataValidation type="whole" operator="between" allowBlank="1" sqref="${ref}"${msg(c.header, `A year from ${c.range[0]} to ${c.range[1]}`)}><formula1>${c.range[0]}</formula1><formula2>${c.range[1]}</formula2></dataValidation>`
      }
      if (c.max) {
        return `<dataValidation type="textLength" operator="lessThanOrEqual" allowBlank="1" sqref="${ref}"${msg(c.header, `At most ${c.max} characters`)}><formula1>${c.max}</formula1></dataValidation>`
      }
      return ''
    })
    .filter(Boolean)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0" tabSelected="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="16"/>
<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rowXml(
    1,
    cols.map((c) => c.header),
    1,
    22,
  )}${rows.map((cells, i) => rowXml(i + 2, cells)).join('')}</sheetData>
${validations.length ? `<dataValidations count="${validations.length}">${validations.join('')}</dataValidations>` : ''}
</worksheet>`
}

function helpSheet(cols: ColumnSpec[]): string {
  const rows = [
    rowXml(1, ['How to fill in your Spindex collection sheet'], 1, 24),
    rowXml(2, [
      'One row per physical copy you own. Two copies of an album (say a vinyl and a CD) are two rows.',
    ]),
    rowXml(3, [
      'Only Artist and Album Title are required. Cells with a dropdown only accept its values.',
    ]),
    rowXml(4, [
      'When done: in Spindex, open Collection → Import and choose this file (saved as .csv), or copy all cells and paste.',
    ]),
    rowXml(6, ['Column', 'Required', 'What to enter', 'Allowed', 'Example', 'Example 2'], 1, 20),
    ...cols.map((c, i) =>
      rowXml(
        7 + i,
        [
          c.header,
          c.required ? 'Yes' : 'No',
          c.help,
          c.values
            ? c.values.join(' / ')
            : c.range
              ? `${c.range[0]}–${c.range[1]}`
              : c.max
                ? `Up to ${c.max} characters`
                : '',
          c.example[0],
          c.example[1],
        ],
        i % 2 ? 0 : 2,
      ),
    ),
  ]
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="2" width="10" customWidth="1"/><col min="3" max="3" width="70" customWidth="1"/><col min="4" max="4" width="36" customWidth="1"/><col min="5" max="6" width="24" customWidth="1"/></cols>
<sheetData>${rows.join('')}</sheetData>
</worksheet>`
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8643C"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF6F1EC"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

export function templateXlsx(ownerNames: readonly string[] = []): Uint8Array {
  const cols = templateColumns(ownerNames)
  return workbook(['Collection', dataSheet(cols)], ['How to fill in', helpSheet(cols)])
}

/** ADR-068: a shelf in the template's own columns, so it can be imported again. */
export function shelfXlsx(
  records: readonly CollectionRecord[],
  members: readonly Pick<Member, 'id' | 'name'>[],
  wants: readonly Want[],
): Uint8Array {
  const owner = new Map(members.map((m) => [m.id, m.name]))
  const day = (t: CollectionRecord['createdAt'] | undefined) =>
    t ? t.toDate().toISOString().slice(0, 10) : ''
  const more = ['Times Played', 'Last Played', 'Added', 'Tracks']
  const plain = (header: string, width = 14): ColumnSpec => ({
    header,
    width,
    required: false,
    help: '',
    example: ['', ''],
  })
  const value: Record<string, (r: CollectionRecord) => string | number | null | undefined> = {
    Artist: (r) => r.artist,
    'Album Title': (r) => r.title,
    'Release Year': (r) => r.year,
    'Pressing Year': (r) => r.pressYear,
    Format: (r) => FORMAT_LABELS[r.format ?? 'vinyl'],
    Edition: (r) => EDITION_LABELS[r.edition ?? 'standard'],
    'Edition Details': (r) => r.variant,
    Owner: (r) => owner.get(r.ownerMemberId),
    'Label / Catalog #': (r) => r.label ?? r.catalogNo,
    Genre: (r) => r.genres?.join(', '),
    Condition: (r) => r.condition,
    'Personal Notes': (r) => r.notes,
    'Discogs URL': (r) => r.discogsReleaseId && discogsUrl(r.discogsReleaseId),
    'Times Played': (r) => r.playCount,
    'Last Played': (r) => day(r.lastPlayedAt),
    Added: (r) => day(r.createdAt),
    Tracks: (r) => r.tracks?.map((t) => `${t.pos} ${t.title}`.trim()).join('\n'),
  }
  const cols = [
    ...templateColumns(members.map((m) => m.name)),
    ...more.map((h) => plain(h, h === 'Tracks' ? 40 : 14)),
  ]
  const wanted = ['Artist', 'Album Title', 'Year', 'Format', 'Details', 'Label / Catalog #']
  return workbook(
    [
      'Collection',
      dataSheet(
        cols,
        records.map((r) => cols.map((c) => String(value[c.header]?.(r) ?? ''))),
      ),
    ],
    [
      'Wantlist',
      dataSheet(
        wanted.map((h) => plain(h, 24)),
        wants.map((w) =>
          [w.artist, w.title, w.year, w.format && FORMAT_LABELS[w.format], w.variant, w.label].map(
            (v) => String(v ?? ''),
          ),
        ),
      ),
    ],
  )
}

function workbook(first: [string, string], second: [string, string]): Uint8Array {
  const ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
  return zipSync({
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${ct}.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${ct}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${ct}.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(first[0])}" sheetId="1" r:id="rId1"/><sheet name="${esc(second[0])}" sheetId="2" r:id="rId2"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(STYLES),
    'xl/worksheets/sheet1.xml': strToU8(first[1]),
    'xl/worksheets/sheet2.xml': strToU8(second[1]),
  })
}

function download(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadShelf(
  records: readonly CollectionRecord[],
  members: readonly Pick<Member, 'id' | 'name'>[],
  wants: readonly Want[],
): void {
  download(
    shelfXlsx(records, members, wants) as BlobPart,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    `spindex-records-${new Date().toISOString().slice(0, 10)}.xlsx`,
  )
}

export function downloadTemplate(kind: 'xlsx' | 'csv', ownerNames: readonly string[] = []): void {
  if (kind === 'xlsx') {
    download(
      templateXlsx(ownerNames) as BlobPart,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'spindex-collection-template.xlsx',
    )
  } else {
    // The BOM keeps Excel from garbling accents.
    download(
      '\uFEFF' + templateCsv(ownerNames),
      'text/csv;charset=utf-8',
      'spindex-collection-template.csv',
    )
  }
}
