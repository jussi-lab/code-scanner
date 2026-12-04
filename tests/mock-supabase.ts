import { randomUUID } from 'node:crypto'
import type { BrowserContext, WebSocketRoute } from '@playwright/test'
import { validate, type Code, type List, type Settings } from '../src/model'

const user = {
  id: 'adfe8851-3a4d-45d7-b09c-ad5b1e7aefcf', aud: 'authenticated', role: 'authenticated',
  email: 'scanner@example.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
}
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const session = () => ({
  access_token: [b64({ alg: 'HS256', typ: 'JWT' }),
    b64({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }), 'fixture'].join('.'),
  refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600, user,
})

export class SupabaseFixture {
  lists: List[] = []
  codes: Code[] = []
  settings: Settings | null = null
  writes = 0
  recovery = 0
  private sockets = new Map<WebSocketRoute, { topic: string; ref: string }>()
  private presences = new Map<WebSocketRoute, { list: string; device: string }>()
  private operations = new Set<string>()

  private emit() {
    for (const [socket, { topic, ref }] of this.sockets) {
      socket.send(JSON.stringify([ref, null, topic, 'broadcast', { type: 'broadcast', event: 'changed', payload: {} }]))
    }
  }

  private emitPresence() {
    const presence = Object.fromEntries([...this.presences].map(([socket, state]) => {
      const ref = this.sockets.get(socket)!.ref
      return [ref + state.list, { metas: [{ ...state, phx_ref: ref }] }]
    }))
    for (const [socket, { topic, ref }] of this.sockets) {
      socket.send(JSON.stringify([ref, null, topic, 'presence_state', presence]))
    }
  }

  async attach(context: BrowserContext) {
    await context.routeWebSocket('wss://test-scanner.invalid/**', socket => {
      socket.onClose(() => {
        this.sockets.delete(socket)
        if (this.presences.delete(socket)) this.emitPresence()
      })
      socket.onMessage(input => {
        if (typeof input !== 'string') return
        const [join, ref, topic, event, payload] = JSON.parse(input)
        if (event === 'phx_join') this.sockets.set(socket, { topic, ref })
        socket.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'ok', response: {} }]))
        if (event === 'presence') {
          if (payload.event === 'track') this.presences.set(socket, payload.payload)
          if (payload.event === 'untrack') this.presences.delete(socket)
          this.emitPresence()
        }
      })
    })
    await context.route('https://test-scanner.invalid/**', async route => {
      const request = route.request()
      const method = request.method()
      const url = new URL(request.url())
      const payload = (request.postDataJSON() ?? {}) as Record<string, string>
      const okay = (data: unknown, status = 200) => route.fulfill({ json: data, status })
      const error = (message: string, status = 400) => okay({ message, code: 'P0001', error_description: message }, status)
      if (url.pathname === '/auth/v1/token') {
        return payload.password !== 'test-password' && url.searchParams.get('grant_type') === 'password'
          ? error('Invalid credentials') : okay(session())
      }
      if (url.pathname === '/auth/v1/user') return okay(user)
      if (url.pathname === '/auth/v1/recover') { this.recovery++; return okay({}) }
      if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 })
      if (url.pathname.endsWith('/scanner_snapshot')) {
        return okay({ lists: this.lists, codes: this.codes, settings: this.settings })
      }
      if (url.pathname.endsWith('/scanner_code')) {
        this.writes++
        if (this.operations.has(payload.op_id)) return okay('ok')
        const list = this.lists.find(item => item.id === payload.parent)
        if (!list) return error('LIST_MISSING')
        const row = this.codes.find(item => item.id === payload.target)
        if (payload.action !== 'add' && row?.updated_at !== payload.expected) return error('CODE_CHANGED')
        const code = validate(list.code_type, payload.value).code
        if (payload.action !== 'delete' && this.codes.some(item => item.list_id === list.id && item.code === code && item !== row)) {
          return error('DUPLICATE')
        }
        const now = new Date().toISOString()
        if (payload.action === 'add') this.codes.push({
          id: payload.target, list_id: payload.parent, code, normalized_code: code, scanned_at: payload.captured, updated_at: now,
        })
        if (payload.action === 'edit' && row) Object.assign(row, { code, normalized_code: code, updated_at: now })
        if (payload.action === 'delete') this.codes = this.codes.filter(item => item !== row)
        list.revision++
        list.updated_at = now
        this.operations.add(payload.op_id)
        this.emit()
        return okay('ok')
      }
      if (url.pathname.endsWith('/scanner_copy')) {
        const source = this.lists.find(item => item.id === payload.source)
        if (!source) return error('LIST_MISSING')
        const copy = { ...source, id: randomUUID(), name: payload.title, archived_at: null,
          last_exported_at: null, last_exported_revision: null, last_export_kind: null, revision: 0 }
        if (payload.include_codes) this.codes.push(...this.codes.filter(code => code.list_id === source.id)
          .map(code => ({ ...code, id: randomUUID(), list_id: copy.id })))
        this.lists.push(copy)
        this.emit()
        return okay(copy.id)
      }
      if (url.pathname.endsWith('/lists')) {
        const now = new Date().toISOString()
        if (method === 'POST') {
          this.lists.push({ id: randomUUID(), name: payload.name, code_type: payload.code_type as List['code_type'],
            scan_method: payload.scan_method as List['scan_method'], archived_at: null, updated_at: now,
            revision: 0, last_exported_at: null, last_exported_revision: null })
        } else {
          const id = url.searchParams.get('id')?.slice(3)
          const list = this.lists.find(item => item.id === id)
          if (method === 'DELETE') {
            this.lists = this.lists.filter(item => item !== list)
            this.codes = this.codes.filter(item => item.list_id !== id)
          } else if (list) {
            Object.assign(list, payload)
            if (!Object.hasOwn(payload, 'last_exported_revision')) {
              list.updated_at = now
              list.revision++
            }
          }
        }
        this.emit()
        return okay({ id: this.lists.at(-1)?.id })
      }
      if (url.pathname.endsWith('/user_settings')) {
        this.settings = request.postDataJSON() as Settings
        this.emit()
        return okay({})
      }
      return error('Unknown fixture route: ' + url.pathname, 404)
    })
  }
}
