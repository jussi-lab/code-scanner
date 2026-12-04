import { randomUUID } from 'node:crypto'
import type { BrowserContext, WebSocketRoute } from '@playwright/test'
import { validate, type Code, type List, type Settings } from '../src/model'

const user = {
  id: 'adfe8851-3a4d-45d7-b09c-ad5b1e7aefcf', aud: 'authenticated', role: 'authenticated',
  email: 'scanner@example.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
}
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const secondUser = { ...user, id: '98bceb69-71a8-47d7-87d7-6cf4b27a34cb', email: 'second@example.invalid' }
const session = (identity: typeof user) => ({
  access_token: [b64({ alg: 'HS256', typ: 'JWT' }),
    b64({ sub: identity.id, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }), 'fixture'].join('.'),
  refresh_token: identity.id, token_type: 'bearer', expires_in: 3600, user: identity,
})

class Account {
  lists: List[] = []
  codes: Code[] = []
  settings: Settings | null = null
  writes = 0
  operations = new Set<string>()
  password = 'test-password'
}

export class SupabaseFixture extends Account {
  second = new Account()
  recovery = 0
  private sockets = new Map<WebSocketRoute, { topic: string; ref: string }>()
  private presences = new Map<WebSocketRoute, { list: string; device: string }>()

  recoveryLink(email: string) {
    const identity = email === secondUser.email ? secondUser : user
    const { access_token, refresh_token } = session(identity)
    const hash = new URLSearchParams({ access_token, refresh_token, expires_in: '3600', token_type: 'bearer', type: 'recovery' })
    return '/code-scanner/#' + hash
  }

  private identify(token?: string) {
    const encoded = token?.split('.')[1]
    if (!encoded) return
    const { sub } = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
    return [user, secondUser].find(identity => identity.id === sub)
  }

  private emit(id: string) {
    for (const [socket, { topic, ref }] of this.sockets) {
      if (topic !== 'realtime:code-scanner:' + id) continue
      socket.send(JSON.stringify([ref, null, topic, 'broadcast', { type: 'broadcast', event: 'changed', payload: {} }]))
    }
  }

  private emitPresence() {
    for (const [socket, { topic, ref }] of this.sockets) {
      const presence = Object.fromEntries([...this.presences].flatMap(([sender, state]) => {
        const channel = this.sockets.get(sender)
        return channel?.topic === topic ? [[channel.ref + state.list, { metas: [{ ...state, phx_ref: channel.ref }] }]] : []
      }))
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
        if (event === 'phx_join') {
          const identity = this.identify(payload.access_token)
          if (payload.config.private !== true || !identity || topic !== 'realtime:code-scanner:' + identity.id) {
            socket.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'error', response: {} }]))
            return
          }
          this.sockets.set(socket, { topic, ref })
        }
        if (event === 'phx_leave') {
          this.sockets.delete(socket)
          if (this.presences.delete(socket)) this.emitPresence()
        }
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
      const accountFor = (id: string) => id === secondUser.id ? this.second : this
      if (url.pathname === '/auth/v1/token') {
        const refreshing = url.searchParams.get('grant_type') === 'refresh_token'
        const identity = [user, secondUser].find(entry => refreshing ? entry.id === payload.refresh_token : entry.email === payload.email)
        return identity && (refreshing || payload.password === accountFor(identity.id).password)
          ? okay(session(identity)) : error('Invalid credentials')
      }
      if (url.pathname === '/auth/v1/recover') { this.recovery++; return okay({}) }
      const identity = this.identify(request.headers()['authorization']?.slice(7))
      if (!identity) return error('Invalid session', 401)
      const account = accountFor(identity.id)
      if (url.pathname === '/auth/v1/user') {
        if (method === 'PUT') account.password = payload.password
        return okay(identity)
      }
      if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 })
      if (url.pathname.endsWith('/scanner_snapshot')) {
        return okay({ lists: account.lists, codes: account.codes, settings: account.settings })
      }
      if (url.pathname.endsWith('/scanner_code')) {
        account.writes++
        if (account.operations.has(payload.op_id)) return okay('ok')
        const list = account.lists.find(item => item.id === payload.parent)
        if (!list) return error('LIST_MISSING')
        const row = account.codes.find(item => item.id === payload.target)
        if (payload.action !== 'add' && row?.updated_at !== payload.expected) return error('CODE_CHANGED')
        const code = validate(list.code_type, payload.value).code
        if (payload.action !== 'delete' && account.codes.some(item => item.list_id === list.id && item.code === code && item !== row)) {
          return error('DUPLICATE')
        }
        const now = new Date().toISOString()
        if (payload.action === 'add') account.codes.push({
          id: payload.target, list_id: payload.parent, code, normalized_code: code, scanned_at: payload.captured, updated_at: now,
        })
        if (payload.action === 'edit' && row) Object.assign(row, { code, normalized_code: code, updated_at: now })
        if (payload.action === 'delete') account.codes = account.codes.filter(item => item !== row)
        list.revision++
        list.updated_at = now
        account.operations.add(payload.op_id)
        this.emit(identity.id)
        return okay('ok')
      }
      if (url.pathname.endsWith('/scanner_copy')) {
        const source = account.lists.find(item => item.id === payload.source)
        if (!source) return error('LIST_MISSING')
        const copy = { ...source, id: randomUUID(), name: payload.title, archived_at: null,
          last_exported_at: null, last_exported_revision: null, last_export_kind: null, revision: 0 }
        if (payload.include_codes) account.codes.push(...account.codes.filter(code => code.list_id === source.id)
          .map(code => ({ ...code, id: randomUUID(), list_id: copy.id })))
        account.lists.push(copy)
        this.emit(identity.id)
        return okay(copy.id)
      }
      if (url.pathname.endsWith('/lists')) {
        const now = new Date().toISOString()
        if (method === 'POST') {
          account.lists.push({ id: randomUUID(), name: payload.name, code_type: payload.code_type as List['code_type'],
            scan_method: payload.scan_method as List['scan_method'], archived_at: null, updated_at: now,
            revision: 0, last_exported_at: null, last_exported_revision: null })
        } else {
          const id = url.searchParams.get('id')?.slice(3)
          const list = account.lists.find(item => item.id === id)
          if (method === 'DELETE') {
            account.lists = account.lists.filter(item => item !== list)
            account.codes = account.codes.filter(item => item.list_id !== id)
          } else if (list) {
            Object.assign(list, payload)
            if (!Object.hasOwn(payload, 'last_exported_revision')) {
              list.updated_at = now
              list.revision++
            }
          }
        }
        this.emit(identity.id)
        return okay({ id: account.lists.at(-1)?.id })
      }
      if (url.pathname.endsWith('/user_settings')) {
        account.settings = request.postDataJSON() as Settings
        this.emit(identity.id)
        return okay({})
      }
      return error('Unknown fixture route: ' + url.pathname, 404)
    })
  }
}
