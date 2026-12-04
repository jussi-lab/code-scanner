import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import { discard, enqueue, integrate, prepareSubmission, readLocal, recordIssue } from './local'
import { empty, rowsWithQueue, type Operation, type Snapshot } from './model'

export class Sync {
  snapshot = empty
  queue: Operation[] = []
  connected = false
  healthy = false
  busy = false
  error = ''
  private scanners: { list?: string }[] = []
  get activeScanner() { return this.scanners.length > 0 }

  hasActiveScanner(list: string) {
    return this.healthy && this.connected && navigator.onLine
      && !this.queue.some(op => op.row.list_id === list)
      && this.scanners.some(scanner => scanner.list === list)
  }
  private channel?: RealtimeChannel
  private bus = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('code-scanner-local')
  private timer?: number
  private scheduled?: number
  private closed = false
  private followUp = false
  private scanningList?: string

  constructor(
    private api: SupabaseClient, readonly user: string,
    private notify: () => void, private onDuplicate: () => void,
  ) {}

  get rows() { return rowsWithQueue(this.snapshot, this.queue) }

  async start() {
    await this.load()
    if (this.closed) return
    window.addEventListener('online', this.online)
    window.addEventListener('offline', this.offline)
    window.addEventListener('focus', this.kick)
    this.bus?.addEventListener('message', this.kick)
    this.timer = window.setInterval(this.kick, 15_000)
    this.channel = this.api.channel('code-scanner:' + this.user, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, this.kick)
      .on('presence', { event: 'sync' }, () => {
        this.scanners = Object.values(this.channel?.presenceState<{ device: string; list?: string }>() ?? {})
          .flat().filter(state => state.device === 'phone')
        this.notify()
      })
      .subscribe(status => {
        if (this.closed) return
        this.connected = status === 'SUBSCRIBED'
        if (this.connected) {
          this.presence()
          this.kick()
        } else {
          this.scanners = []
        }
        this.notify()
      })
    this.kick()
  }

  scanning(list?: string) {
    this.scanningList = list
    this.presence()
  }

  private presence() {
    if (!this.connected || !this.channel || !navigator.onLine) return
    if (this.scanningList && navigator.maxTouchPoints > 0) void this.channel.track({ device: 'phone', list: this.scanningList })
    else if (navigator.maxTouchPoints > 0) void this.channel.untrack()
  }

  close() {
    this.closed = true
    window.removeEventListener('online', this.online)
    window.removeEventListener('offline', this.offline)
    window.removeEventListener('focus', this.kick)
    clearInterval(this.timer)
    clearTimeout(this.scheduled)
    this.bus?.close()
    if (this.channel) void this.api.removeChannel(this.channel)
  }

  private online = () => {
    this.presence()
    this.kick()
  }

  private offline = () => {
    this.healthy = false
    this.scanners = []
    this.notify()
  }

  private async load() {
    const data = await readLocal(this.user)
    if (this.closed) return
    this.snapshot = data.snapshot
    this.queue = data.queue
    this.notify()
  }

  private changed() {
    this.bus?.postMessage(null)
    return this.load()
  }

  async put(operation: Operation) {
    const result = await enqueue(this.user, operation)
    if (this.closed) return result
    await this.changed()
    this.kick()
    return result
  }

  async dismiss(id: string) {
    await discard(this.user, id)
    if (!this.closed) await this.changed()
  }

  kick = () => {
    if (this.closed) return
    if (this.busy) {
      this.followUp = true
      return
    }
    clearTimeout(this.scheduled)
    this.scheduled = window.setTimeout(() => void this.flush(), 120)
  }

  private async flush() {
    if (this.closed) return
    this.busy = true
    this.notify()
    try {
      if (navigator.locks) {
        await navigator.locks.request('code-scanner-sync:' + this.user, () => this.reconcile())
      } else {
        await this.reconcile()
      }
    } catch (error) {
      if (this.closed) return
      this.error = error instanceof Error ? error.message : 'syncFailed'
      this.healthy = false
    } finally {
      this.busy = false
      if (!this.closed) {
        this.notify()
        if (this.followUp) {
          this.followUp = false
          this.kick()
        }
      }
    }
  }

  private async reconcile() {
    if (this.closed) return
    await this.load()
    if (!navigator.onLine || this.closed) return
    const acknowledged: string[] = []
    let hadDuplicate = false
    for (const item of this.queue) {
      if (!navigator.onLine || this.closed) return
      if (item.issue) continue
      const operation = await prepareSubmission(this.user, item.id)
      if (!operation) continue
      if (this.closed) return
      this.queue = this.queue.map(queued => queued.id === operation.id ? operation : queued)
      this.notify()
      const { row } = operation
      const { error } = await this.api.rpc('scanner_code', {
        op_id: operation.id, action: operation.action, target: row.id, parent: row.list_id,
        value: row.code, captured: row.scanned_at, expected: operation.expected,
      })
      if (this.closed) return
      if (!error) acknowledged.push(operation.id)
      else if (operation.action === 'add' && error.message === 'DUPLICATE') {
        hadDuplicate = true
        acknowledged.push(operation.id)
      } else if (['LIST_MISSING', 'CODE_CHANGED', 'DUPLICATE', 'CODE_KEY_CONFLICT'].includes(error.message) || error.code === '23505') {
        await recordIssue(this.user, operation, error.code === '23505' ? 'DUPLICATE' : error.message)
      } else if (error.code?.startsWith('22') || error.code?.startsWith('23')) {
        await recordIssue(this.user, operation, 'CODE_INVALID')
      } else {
        throw new Error('syncFailed')
      }
    }
    const { data, error } = await this.api.rpc('scanner_snapshot')
    if (this.closed) return
    if (error || !data) throw new Error('syncFailed')
    await integrate(this.user, data as Snapshot, acknowledged)
    await this.load()
    if (hadDuplicate) this.onDuplicate()
    this.healthy = true
    this.error = ''
  }
}
