import {
  BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource,
} from '@zxing/library'

export function decoder(qr: boolean) {
  const hints = new Map([
    [DecodeHintType.POSSIBLE_FORMATS, qr ? [BarcodeFormat.QR_CODE] : [
      BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.EAN_13, BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.ITF,
    ]],
  ])
  const reader = new MultiFormatReader()
  reader.setHints(hints)

  function read(gray: Uint8ClampedArray, width: number, height: number) {
    try {
      return reader.decodeWithState(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(gray, width, height)))).getText()
    } catch {
      return null
    }
  }

  return (canvas: HTMLCanvasElement) => {
    const { width, height } = canvas
    const pixels = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height).data
    const gray = new Uint8ClampedArray(width * height)
    for (let i = 0, j = 0; j < gray.length; i += 4, j++) {
      gray[j] = (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) >> 2
    }
    const result = read(gray, width, height)
    if (result !== null || qr) return result

    // Linear readers scan across rows. Also try labels aligned vertically.
    const rotated = new Uint8ClampedArray(gray.length)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) rotated[x * height + height - y - 1] = gray[y * width + x]
    }
    return read(rotated, height, width)
  }
}
