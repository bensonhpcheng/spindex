import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { validBarcode } from './releaseLookup'

/**
 * ADR-054: reads barcodes on the device (iPhone Safari has no built-in reader).
 * About 1 MB, so it is loaded only when the scanner opens, and served from our
 * own site rather than the library's default CDN. No picture leaves the device.
 */
prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) =>
      path.endsWith('.wasm') ? wasmUrl : prefix + path,
  },
})

async function read(image: ImageData): Promise<string | null> {
  const found = await readBarcodes(image, { formats: ['EAN13', 'UPCA'], maxNumberOfSymbols: 1 })
  const digits = found[0]?.text.replace(/\D/g, '') ?? ''
  return validBarcode(digits) ? digits : null
}

const canvas = document.createElement('canvas')

function pixels(source: CanvasImageSource, width: number, height: number, max: number): ImageData {
  const scale = Math.min(1, max / Math.max(width, height))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

export async function readFrame(video: HTMLVideoElement): Promise<string | null> {
  if (!video.videoWidth) return null
  return read(pixels(video, video.videoWidth, video.videoHeight, 1280))
}

export async function readPhoto(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file)
  try {
    // A small barcode on a big sleeve needs the detail; a blurry one reads better smaller.
    return (
      (await read(pixels(bitmap, bitmap.width, bitmap.height, 2400))) ??
      (await read(pixels(bitmap, bitmap.width, bitmap.height, 1000)))
    )
  } finally {
    bitmap.close()
  }
}
