import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { validBarcode } from './releaseLookup'

/**
 * ADR-054, 074: reads barcodes on the device (iPhone Safari has no built-in reader).
 * The reader is a 1 MB file on our own site, kept with the app for offline use. No
 * picture leaves the device.
 *
 * The library remembers a failed download for as long as the app stays open, which on
 * a Home Screen app can be days. So the file is fetched here, and only a reader that
 * started is kept: the next try starts over.
 */
let ready: Promise<unknown> | null = null

/** The reader didn't arrive, or didn't start. `message` says why, for a screenshot. */
export class ReaderError extends Error {
  name = 'ReaderError'
}

async function download(): Promise<ArrayBuffer> {
  const res = await fetch(wasmUrl, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`download ${res.status}`)
  return res.arrayBuffer()
}

async function start(): Promise<void> {
  if (typeof WebAssembly === 'undefined') throw new Error('WebAssembly is off')
  const wasmBinary = await download().catch(async () => {
    await new Promise((r) => setTimeout(r, 800))
    return download()
  })
  await prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true })
}

export function loadReader(): Promise<unknown> {
  ready ??= start().catch((err: unknown) => {
    ready = null
    const { name, message } = err as Error
    throw new ReaderError(`${name}: ${message}`.slice(0, 120))
  })
  return ready
}

async function read(image: ImageData): Promise<string | null> {
  await loadReader()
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
