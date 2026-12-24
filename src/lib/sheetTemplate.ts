/**
 * The blank collection sheet offered in Settings and on the Import page
 * (ADR-048). Every header is one the importer recognises (importSheet.ts
 * HEADER_ALIASES); a test keeps the two in step.
 */

export const TEMPLATE_COLUMNS = [
  'Artist',
  'Album Title',
  'Release Year',
  'Format',
  'Owner',
  'Label / Catalog #',
  'Country / Pressing Info',
  'Genre',
  'Condition',
  'Personal Notes',
  'Discogs URL',
] as const

/** What each column takes — shown next to the download button. */
export const TEMPLATE_HELP: Record<(typeof TEMPLATE_COLUMNS)[number], string> = {
  Artist: 'Required. “Various Artists” for compilations.',
  'Album Title': 'Required.',
  'Release Year': '4 digits, or leave blank.',
  Format: 'Vinyl or CD. Blank means vinyl.',
  Owner: 'Whose record it is — must match an owner name in Settings. Blank means you.',
  'Label / Catalog #': 'e.g. Asylum 7E-1084',
  'Country / Pressing Info': 'e.g. US, 1976 first press',
  Genre: 'Several? Separate with / or ,',
  Condition: 'M, NM, VG+, VG, G+, G or P',
  'Personal Notes': 'Anything — where you bought it, who gave it.',
  'Discogs URL': 'A discogs.com/release/… link, if you have one.',
}

/** Rows starting with this note are skipped on import, so the examples never land in a collection. */
export const EXAMPLE_NOTE = 'EXAMPLE – delete this row'

const EXAMPLES: string[][] = [
  [
    'Joni Mitchell',
    'Blue',
    '1971',
    'Vinyl',
    '',
    'Reprise MS 2038',
    'US',
    'Folk',
    'VG+',
    EXAMPLE_NOTE,
    '',
  ],
  [
    'Various Artists',
    'Woodstock',
    '1970',
    'CD',
    '',
    'Cotillion',
    'US',
    'Rock',
    'NM',
    EXAMPLE_NOTE,
    '',
  ],
]

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

export function templateCsv(): string {
  return [TEMPLATE_COLUMNS as readonly string[], ...EXAMPLES]
    .map((row) => row.map(cell).join(','))
    .join('\r\n')
}

/** Starts the download in the browser. The BOM keeps Excel from garbling accents. */
export function downloadTemplate(): void {
  const blob = new Blob(['\uFEFF' + templateCsv()], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'spindex-collection-template.csv'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
