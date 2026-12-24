import { strFromU8, unzipSync } from 'fflate'

/**
 * Reads the first sheet of an .xlsx file into rows of text (ADR-049), so a
 * filled-in template imports directly — from Excel, Numbers or a Google Sheets
 * download. Formulas are read as their last saved value.
 */
export function readXlsx(bytes: Uint8Array): string[][] {
  const files = unzipSync(bytes, {
    filter: (f) =>
      /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(
        f.name,
      ),
  })
  const xml = (name: string) =>
    files[name] ? new DOMParser().parseFromString(strFromU8(files[name]), 'application/xml') : null
  const byTag = (node: Document | Element, tag: string) =>
    Array.from(node.getElementsByTagName(tag))

  // The first sheet in tab order, through the workbook's relationships.
  let sheetPath = 'xl/worksheets/sheet1.xml'
  const workbook = xml('xl/workbook.xml')
  const rels = xml('xl/_rels/workbook.xml.rels')
  const first = workbook ? byTag(workbook, 'sheet')[0] : undefined
  const rid =
    first?.getAttribute('r:id') ??
    first?.getAttributeNS(
      'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
      'id',
    )
  const target =
    rels && rid
      ? byTag(rels, 'Relationship')
          .find((r) => r.getAttribute('Id') === rid)
          ?.getAttribute('Target')
      : null
  if (target)
    sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`

  const shared = (() => {
    const doc = xml('xl/sharedStrings.xml')
    return doc
      ? byTag(doc, 'si').map((si) =>
          byTag(si, 't')
            .map((t) => t.textContent ?? '')
            .join(''),
        )
      : []
  })()

  const sheet = xml(sheetPath)
  if (!sheet) throw new Error('No worksheet found in that file.')
  const colIndex = (ref: string) => {
    const letters = ref.match(/^[A-Z]+/)?.[0] ?? 'A'
    return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
  }

  const rows: string[][] = []
  for (const row of byTag(sheet, 'row')) {
    const r = Number(row.getAttribute('r')) - 1
    const cells: string[] = []
    for (const c of byTag(row, 'c')) {
      const type = c.getAttribute('t')
      const v = byTag(c, 'v')[0]?.textContent ?? ''
      const text =
        type === 's'
          ? (shared[Number(v)] ?? '')
          : type === 'inlineStr'
            ? byTag(c, 't')
                .map((t) => t.textContent ?? '')
                .join('')
            : type === 'b'
              ? v === '1'
                ? 'TRUE'
                : 'FALSE'
              : v
      cells[colIndex(c.getAttribute('r') ?? 'A')] = text
    }
    rows[Number.isFinite(r) && r >= 0 ? r : rows.length] = Array.from(cells, (x) => x ?? '')
  }
  return Array.from(rows, (x) => x ?? [])
}

/** As tab-separated text, the form the importer already reads. */
export function xlsxToTsv(bytes: Uint8Array): string {
  return readXlsx(bytes)
    .map((row) => row.map((cell) => cell.replace(/[\t\r\n]+/g, ' ')).join('\t'))
    .join('\n')
}
