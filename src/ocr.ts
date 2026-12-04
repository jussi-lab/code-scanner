import { createWorker, PSM, type Worker } from 'tesseract.js'

export class TextScanner {
  private worker?: Promise<Worker>

  ready() {
    const base = new URL(import.meta.env.BASE_URL + 'ocr/', location.origin)
    this.worker ??= createWorker('eng', 1, {
      workerPath: new URL('worker.min.js', base).href,
      corePath: new URL('tesseract-core-lstm.wasm.js', base).href,
      langPath: base.href,
      workerBlobURL: false,
      cachePath: 'code-scanner-ocr',
    }).then(async worker => {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
      return worker
    }).catch(error => {
      this.worker = undefined
      throw error
    })
    return this.worker
  }

  async recognize(canvas: HTMLCanvasElement) {
    const worker = await this.ready()
    return (await worker.recognize(canvas)).data.text
  }

  close() {
    void this.worker?.then(worker => worker.terminate()).catch(() => undefined)
  }
}
