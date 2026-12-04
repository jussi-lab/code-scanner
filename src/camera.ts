import type { Method } from './model'
import type { TextScanner } from './ocr'

type Controls = MediaTrackCapabilities & { zoom?: { min: number; max: number; step: number }; torch?: boolean; focusMode?: string[] }

export class Camera {
  private stream?: MediaStream
  private facing: 'environment' | 'user' = 'environment'
  private deviceId?: string
  private timer?: number
  private canvas = document.createElement('canvas')
  private decode?: (canvas: HTMLCanvasElement) => string | null
  private zoom = 1
  private nativeZoom?: Controls['zoom']
  private digitalZoom = 1
  private constraints: Record<string, number | boolean | string> = {}
  private zoomTask = Promise.resolve()
  private torch = false
  private last: string | null = null
  private misses = 0
  private busy = false
  private generation = 0
  private closed = false
  private textScanner?: TextScanner

  constructor(
    private video: HTMLVideoElement, private frame: HTMLElement, private method: Method,
    private zoomInput: HTMLInputElement, private torchButton: HTMLButtonElement, private switchButton: HTMLButtonElement,
    private blocked: () => boolean, private found: (text: string) => Promise<void>,
    private status: (key: string) => void, private running: (active: boolean) => void,
  ) {
    this.zoom = Math.max(1, Number(localStorage.getItem('code-scanner-zoom')) || 1)
    this.zoomInput.oninput = () => {
      this.zoom = Number(this.zoomInput.value)
      localStorage.setItem('code-scanner-zoom', String(this.zoom))
      const generation = this.generation
      const requested = this.zoom
      this.zoomTask = this.zoomTask.then(async () => {
        if (generation === this.generation && requested === this.zoom) await this.applyZoom(requested, generation)
      })
    }
    this.torchButton.onclick = () => void this.toggleTorch()
    this.switchButton.onclick = () => void this.switchCamera()
  }

  async start() {
    this.stopVideo()
    const generation = this.generation
    this.zoomInput.disabled = true
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecureCamera')
      this.status('cameraStarting')
      const video: MediaTrackConstraints = { width: { ideal: 1920 }, height: { ideal: 1080 } }
      if (this.deviceId) video.deviceId = { exact: this.deviceId }
      else video.facingMode = { ideal: this.facing }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video })
      if (this.closed || generation !== this.generation) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      this.stream = stream
      this.video.srcObject = stream
      await this.video.play()
      if (generation !== this.generation) return
      const track = stream.getVideoTracks()[0]
      const caps: Controls = track.getCapabilities?.() ?? {}
      this.nativeZoom = caps.zoom
      this.constraints = {}
      this.setDigitalZoom(1)
      this.torch = false
      this.torchButton.setAttribute('aria-pressed', 'false')
      this.torchButton.hidden = !caps.torch
      this.zoomInput.min = String(Math.max(1, this.nativeZoom?.min ?? 1))
      this.zoomInput.max = String(Math.max(1, this.nativeZoom?.max ?? 4))
      this.zoomInput.step = String(this.nativeZoom?.step || 0.1)
      this.zoomInput.value = String(this.zoom)
      this.zoom = Number(this.zoomInput.value)
      if (caps.focusMode?.includes('continuous')) await this.constrain({ focusMode: 'continuous' })
      await this.applyZoom(this.zoom, generation)
      if (generation !== this.generation) return
      this.zoomInput.disabled = false
      if (this.method !== 'ocr') this.decode = (await import('./decoder')).decoder(this.method === 'qr')
      if (generation !== this.generation) return
      track.addEventListener('ended', () => {
        if (generation === this.generation) {
          this.stopVideo()
          this.status('cameraUnavailable')
        }
      }, { once: true })
      this.status('')
      this.running(true)
      if (this.method !== 'ocr') this.timer = window.setInterval(() => void this.tick(), 140)
    } catch (error) {
      if (generation !== this.generation) return
      this.stopVideo()
      this.status(error instanceof Error && error.message === 'insecureCamera' ? 'insecureCamera'
        : error instanceof Error && error.name === 'NotAllowedError' ? 'cameraDenied' : 'cameraUnavailable')
    }
  }

  private async switchCamera() {
    this.facing = this.facing === 'environment' ? 'user' : 'environment'
    const track = this.stream?.getVideoTracks()[0]
    const current = track?.getSettings().deviceId
    const devices = (await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? [])
      .filter(device => device.kind === 'videoinput' && device.deviceId)
    if (this.closed) return
    const index = devices.findIndex(device => device.deviceId === current)
    this.deviceId = devices.length > 1 ? devices[(index + 1) % devices.length].deviceId : undefined
    await this.start()
  }

  private async constrain(options: Record<string, number | boolean | string>) {
    const track = this.stream?.getVideoTracks()[0]
    if (!track) return false
    const constraints = { ...this.constraints, ...options }
    try {
      await track.applyConstraints({ advanced: [constraints as MediaTrackConstraintSet] })
      if (track !== this.stream?.getVideoTracks()[0]) return false
      this.constraints = constraints
      return true
    } catch {
      return false
    }
  }

  private async applyZoom(requested: number, generation: number) {
    const track = this.stream?.getVideoTracks()[0]
    if (!track) return
    const reported = () => (track.getSettings() as MediaTrackSettings & { zoom?: number }).zoom
    let hardware = reported() ?? 1
    if (this.nativeZoom) {
      const applied = await this.constrain({ zoom: requested })
      if (generation !== this.generation) return
      const actual = reported()
      if (applied && actual !== undefined && Math.abs(actual - requested) <= 0.05) {
        this.setDigitalZoom(1)
        return
      }
      // Optional advanced constraints may resolve while being ignored.
      // Return the hardware to its baseline before applying a digital crop.
      await this.constrain({ zoom: this.nativeZoom.min })
      if (generation !== this.generation) return
      hardware = reported() ?? 1
      this.nativeZoom = undefined
      this.zoomInput.min = '1'
      this.zoomInput.max = '4'
      this.zoomInput.step = '0.1'
      this.zoomInput.value = String(this.zoom)
      this.zoom = Number(this.zoomInput.value)
    }
    this.setDigitalZoom(Math.max(1, Math.min(4, requested) / hardware))
  }

  private setDigitalZoom(scale: number) {
    this.digitalZoom = Math.min(4, scale)
    this.video.style.transform = this.digitalZoom === 1 ? 'none' : 'scale(' + this.digitalZoom + ')'
  }

  private async toggleTorch() {
    const generation = this.generation
    this.zoomTask = this.zoomTask.then(async () => {
      if (generation !== this.generation) return
      if (await this.constrain({ torch: !this.torch }) && generation === this.generation) {
        this.torch = !this.torch
        this.torchButton.setAttribute('aria-pressed', String(this.torch))
      }
    })
    await this.zoomTask
  }

  private crop() {
    const { videoWidth, videoHeight, clientWidth, clientHeight } = this.video
    const frame = this.frame.getBoundingClientRect()
    const videoRect = this.video.getBoundingClientRect()
    const scale = Math.max(clientWidth / videoWidth, clientHeight / videoHeight)
      * this.digitalZoom
    const width = Math.round(frame.width / scale)
    const height = Math.round(frame.height / scale)
    const centerX = frame.left + frame.width / 2 - (videoRect.left + videoRect.width / 2)
    const centerY = frame.top + frame.height / 2 - (videoRect.top + videoRect.height / 2)
    if (!width || !height || !Number.isFinite(width + height)) return null
    const outputScale = Math.min(1, (this.method === 'ocr' ? 1600 : 960) / width)
    this.canvas.width = Math.max(1, Math.round(width * outputScale))
    this.canvas.height = Math.max(1, Math.round(height * outputScale))
    const context = this.canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(this.video, (videoWidth - width) / 2 + centerX / scale,
      (videoHeight - height) / 2 + centerY / scale, width, height, 0, 0, this.canvas.width, this.canvas.height)
    return this.canvas
  }

  private async tick() {
    if (this.busy || this.blocked() || this.video.readyState < 2) return
    const canvas = this.crop()
    if (!canvas) return
    const value = this.decode?.(canvas) ?? null
    if (value === null) {
      this.misses++
      if (this.misses >= 8) this.last = null
      return
    }
    this.misses = 0
    if (value === this.last) return
    this.last = value
    this.busy = true
    try { await this.found(value) } finally { this.busy = false }
  }

  async capture() {
    if (this.busy || this.blocked() || this.video.readyState < 2) return
    const canvas = this.crop()
    if (!canvas) return
    const generation = this.generation
    this.busy = true
    this.status('ocrLoading')
    try {
      const { TextScanner } = await import('./ocr')
      if (generation !== this.generation) return
      this.textScanner ??= new TextScanner()
      const text = await this.textScanner.recognize(canvas)
      if (generation !== this.generation) return
      this.status(text.trim() ? '' : 'ocrEmpty')
      if (text.trim()) await this.found(text)
    } catch {
      if (generation === this.generation) this.status('ocrUnavailable')
    } finally {
      this.busy = false
    }
  }

  private stopVideo() {
    this.generation++
    clearInterval(this.timer)
    this.stream?.getTracks().forEach(track => track.stop())
    this.stream = undefined
    this.video.srcObject = null
    this.running(false)
  }

  close() {
    this.closed = true
    this.stopVideo()
    this.textScanner?.close()
  }
}
