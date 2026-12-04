export type Kind = 'imei' | 'mac' | 'serial' | 'general'
export type Method = 'qr' | 'barcode' | 'ocr'

export type ExportKind = 'file' | 'download'

export interface List {
  id: string
  name: string
  code_type: Kind
  scan_method: Method
  updated_at: string
  archived_at: string | null
  revision: number
  last_exported_at: string | null
  last_exported_revision: number | null
  last_export_kind?: ExportKind | null
}

export interface Code {
  id: string
  list_id: string
  code: string
  normalized_code: string
  scanned_at: string
  updated_at: string
}

export interface Settings {
  language: 'fi' | 'en'
  theme: 'auto' | 'light' | 'dark'
  sound_enabled: boolean
  vibration_enabled: boolean
}

export const defaults: Settings = {
  language: 'fi', theme: 'auto', sound_enabled: true, vibration_enabled: true,
}

export interface Snapshot {
  lists: List[]
  codes: Code[]
  settings: Settings | null
}

export interface Operation {
  id: string
  action: 'add' | 'edit' | 'delete'
  row: Code
  expected: string | null
  issue?: string
  submitted?: boolean
}

export function isDraft(operation: Operation | undefined) {
  return operation?.action === 'add' && operation.submitted === false && !operation.issue
}

export const empty: Snapshot = { lists: [], codes: [], settings: null }

export function validate(kind: Kind, raw: string) {
  let code = kind === 'serial' || kind === 'imei'
    ? raw.replace(/^[\t-\r ]+|[\t-\r ]+$/g, '') : raw
  if (!code.trim()) return { code, issue: 'empty' as const }
  if (code.includes('\0')) return { code, issue: 'nullCharacter' as const }
  if (kind === 'imei') {
    if (!/^\d{15}$/.test(code)) return { code, issue: 'imeiLength' as const }
    const sum = Array.from(code, (digit, index) => {
      const n = Number(digit) * (index % 2 === 0 ? 1 : 2)
      return n > 9 ? n - 9 : n
    }).reduce((a, b) => a + b, 0)
    if (sum % 10 !== 0) return { code, issue: 'imeiChecksum' as const }
  }
  if (kind === 'mac') {
    if (!/^(?:[\da-f]{12}|(?:[\da-f]{2}:){5}[\da-f]{2}|(?:[\da-f]{2}-){5}[\da-f]{2}|(?:[\da-f]{4}\.){2}[\da-f]{4})$/i.test(code.trim())) {
      return { code, issue: 'macFormat' as const }
    }
    code = code.replace(/[^\da-f]/gi, '').toUpperCase().match(/../g)!.join(':')
  }
  return { code, issue: null }
}

const dateFormat = new Intl.DateTimeFormat('fi-FI', {
  timeZone: 'Europe/Helsinki', day: 'numeric', month: 'numeric', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

export function formatTime(iso: string) {
  const part = Object.fromEntries(dateFormat.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]))
  return `${part.day}.${part.month}.${part.year} klo ${part.hour}.${part.minute}.${part.second}`
}

export function filename(title: string) {
  const clean = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().replace(/[. ]+$/, '')
  const name = Array.from(clean).slice(0, 100).join('').replace(/[. ]+$/, '') || 'Code Scanner'
  return (/^(CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³])(?:\.|$)/i.test(name) ? '_' : '') + name + '.xlsx'
}

export function ordered(codes: Code[]) {
  return [...codes].sort((a, b) => Date.parse(a.scanned_at) - Date.parse(b.scanned_at) || a.id.localeCompare(b.id))
}

export function rowsWithQueue(snapshot: Snapshot, queue: Operation[]) {
  const rows = new Map(snapshot.codes.map(row => [row.id, row]))
  for (const op of queue) {
    if (op.issue) continue
    if (op.action === 'delete') rows.delete(op.row.id)
    else rows.set(op.row.id, op.row)
  }
  return ordered([...rows.values()])
}

export function duplicate(rows: Code[], candidate: Code) {
  return rows.some(row => row.list_id === candidate.list_id
    && row.code === candidate.code && row.id !== candidate.id)
}

export function ocrCandidates(kind: Kind, text: string) {
  const complete = kind === 'imei' ? /[0-9OISB]{15}/gi
    : kind === 'mac' ? /(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}|(?:[0-9a-f]{4}\.){2}[0-9a-f]{4}|[0-9a-f]{12}/gi
      : /[^\s]+/g
  return [...new Set(text.match(complete) ?? text.trim().split(/\s+/))].filter(Boolean)
}
