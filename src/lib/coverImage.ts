/**
 * Uploaded cover photos (zero cost: no Firebase Storage). The photo is
 * cropped square, shrunk and stored as a JPEG data URL in the record's
 * coverUrl — about 40–120 KB, well inside Firestore's 1 MB document limit.
 */

import { MAX_COVER_DATA } from './records'

export { isDataCover } from './records'

/** Centre-crops to a square, scales to `size` px and re-encodes until it fits. */
export async function photoToCover(file: File, size = 600): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  let px = Math.min(size, side)
  for (let attempt = 0; attempt < 6; attempt++) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = px
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    ctx.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      px,
      px,
    )
    const url = canvas.toDataURL('image/jpeg', attempt < 3 ? 0.82 - attempt * 0.12 : 0.6)
    if (url.length <= MAX_COVER_DATA) return url
    if (attempt >= 2) px = Math.round(px * 0.8)
  }
  throw new Error('photo too large')
}
