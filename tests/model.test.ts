import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { makeExcel } from '../src/excel'
import { enqueue, integrate, prepareSubmission, readLocal, recordIssue } from '../src/local'
import { empty, filename, formatTime, rowsWithQueue, validate, type Code, type List, type Operation } from '../src/model'

const readTime = '2026-07-16T10:00:33.000Z'
const list: List = {
  id: 'list', name: 'Wilderness & Safaris', code_type: 'general',
  scan_method: 'barcode', updated_at: readTime, revision: 1,
  archived_at: null, last_exported_at: null, last_exported_revision: null,
}
const row = (code: string, id = code, scanned_at = readTime): Code => ({
  id, code, normalized_code: code, list_id: list.id, scanned_at, updated_at: scanned_at,
})
const operation = (code: string, id: string): Operation => ({
  id: 'op-' + id, action: 'add', row: row(code, id), expected: null,
})

describe('device codes', () => {
  it('checks IMEI length and Luhn while keeping leading zeroes', () => {
    expect(validate('imei', ' 000000000000018 ')).toEqual({ code: '000000000000018', issue: null })
    expect(validate('imei', '490154203237518').issue).toBe(null)
    expect(validate('imei', '490154203237519').issue).toBe('imeiChecksum')
    expect(validate('imei', '9').issue).toBe('imeiLength')
  })

  it('normalizes the four MAC formats and warns on invalid values', () => {
    for (const mac of ['7C:D9:F4:0A:46:56', '7C-D9-F4-0A-46-56', '7CD9F40A4656', '7cd9.f40a.4656']) {
      expect(validate('mac', mac)).toEqual({ code: '7C:D9:F4:0A:46:56', issue: null })
    }
    expect(validate('mac', '7G:D9:F4:0A:46:56').issue).toBe('macFormat')
  })

  it('preserves case, symbols and internal whitespace', () => {
    expect(validate('serial', '\tAb-  c/1\n')).toEqual({ code: 'Ab-  c/1', issue: null })
    expect(validate('general', '\tAb-  c/1\n')).toEqual({ code: '\tAb-  c/1\n', issue: null })
    expect(validate('general', ' \t\n').issue).toBe('empty')
    expect(validate('general', 'a\0b').issue).toBe('nullCharacter')
  })
})

describe('IndexedDB queue', () => {
  it('blocks concurrent duplicates atomically by list and separates users', async () => {
    const results = await Promise.all([enqueue('user1', operation('A', '1')), enqueue('user1', operation('A', '2'))])
    expect(results.sort()).toEqual(['duplicate', 'ok'])
    expect(await enqueue('user1', operation('a', '3'))).toBe('ok')
    expect(await enqueue('user2', operation('A', '4'))).toBe('ok')
    const another = operation('A', '5')
    another.row.list_id = 'another'
    expect(await enqueue('user1', another)).toBe('ok')
    expect((await readLocal('user2')).queue).toHaveLength(1)
    expect((await readLocal('user1')).queue).toHaveLength(3)
  })

  it('atomically replaces or cancels an unsent add and rejects duplicates', async () => {
    const user = 'draft'
    const draft = operation('0001', 'a')
    await enqueue(user, draft)
    await enqueue(user, operation('0002', 'b'))
    const edit: Operation = { ...draft, id: 'edit', action: 'edit', row: row('0002', 'a', '2026-07-17T10:00:00Z') }
    expect(await enqueue(user, edit)).toBe('duplicate')
    edit.row.code = edit.row.normalized_code = '0003'
    expect(await enqueue(user, edit)).toBe('ok')
    expect(await prepareSubmission(user, draft.id)).toBeUndefined()
    const { queue } = await readLocal(user)
    expect(queue.find(item => item.id === edit.id)).toMatchObject({
      action: 'add', row: { id: 'a', code: '0003', scanned_at: readTime }, submitted: false,
    })
    expect(await enqueue(user, { ...edit, id: 'cancel', action: 'delete' })).toBe('ok')
    expect(await prepareSubmission(user, edit.id)).toBeUndefined()
    expect((await readLocal(user)).queue.map(item => item.row.code)).toEqual(['0002'])
  })

  it('keeps an attempted payload immutable after a lost response and across readers', async () => {
    const user = 'submitted'
    const draft = operation('OLD', 'a')
    await enqueue(user, draft)
    const wire = await prepareSubmission(user, draft.id)
    const changes = ['edit', 'delete'].map((action, index) => enqueue(user, {
      ...draft, id: 'change-' + index, action: action as 'edit' | 'delete', row: row('NEW', 'a'),
    }))
    expect(await Promise.all(changes)).toEqual(['pending', 'pending'])
    expect((await readLocal(user)).queue).toEqual([wire])
    expect(await prepareSubmission(user, draft.id)).toEqual(wire)
  })

  it('retains failed operations and atomically removes acknowledged ones', async () => {
    const saved = operation('0001', '6')
    const failed = operation('0002', '7')
    await enqueue('isolated', saved)
    await enqueue('isolated', failed)
    await recordIssue('isolated', failed, 'LIST_MISSING')
    await integrate('isolated', { ...empty, lists: [list], codes: [saved.row] }, [saved.id])
    const { snapshot, queue } = await readLocal('isolated')
    expect(queue).toEqual([{ ...failed, submitted: false, issue: 'LIST_MISSING' }])
    expect(rowsWithQueue(snapshot, queue)).toEqual([saved.row])
    expect(snapshot.codes[0].scanned_at).toBe(readTime)
  })
})

describe('Excel export', () => {
  it('formats Helsinki time with the correct seasonal offset', () => {
    expect(formatTime(readTime)).toBe('16.7.2026 klo 13.00.33')
    expect(formatTime('2026-12-04T22:04:07.000Z')).toBe('5.12.2026 klo 00.04.07')
  })

  it('sanitizes Windows filenames, including reserved device names', () => {
    expect(filename('CON.txt')).toBe('_CON.txt.xlsx')
    expect(filename(' Device <A>: / ?  ')).toBe('Device _A__ _ _.xlsx')
    expect(filename('...')).toBe('Code Scanner.xlsx')
  })

  it('produces one four-column sheet with text cell IDs and no formulas', async () => {
    const codes = [row('=1+9', 'b'), row('00001234567890123456', 'a'),
      row('  a & b\r\n_x000D_', 'c'), row('1/2/2026', 'd')]
    const result = await makeExcel(list, codes, 'Yleinen koodi')
    const files = unzipSync(new Uint8Array(await result.arrayBuffer()))
    const xml = (name: string) => strFromU8(files['xl/' + name])
    const sheet = xml('worksheets/sheet1.xml')
    const strings = xml('sharedStrings.xml')
    expect(Object.keys(files).filter(name => /^xl\/worksheets\/sheet/.test(name))).toEqual(['xl/worksheets/sheet1.xml'])
    const shared = [...strings.matchAll(/<si><t[^>]*>([\s\S]*?)<\/t><\/si>/g)].map(entry => entry[1])
    const cells = new Map([...sheet.matchAll(/<c\b([^>]*)><v>([^<]*)<\/v><\/c>/g)].map(([, attrs, value]) => {
      const coord = /\br="([^"]+)"/.exec(attrs)?.[1]
      return [coord, attrs.includes('t="s"') ? shared[Number(value)] : Number(value)]
    }))
    expect(Object.fromEntries(cells)).toEqual({
      A1: 'Wilderness &amp; Safaris',
      A3: '#', B3: 'Tyyppi', C3: 'Koodi', D3: 'Aika',
      A4: 1, B4: 'Yleinen koodi', C4: '00001234567890123456', D4: '16.7.2026 klo 13.00.33',
      A5: 2, B5: 'Yleinen koodi', C5: '=1+9', D5: '16.7.2026 klo 13.00.33',
      A6: 3, B6: 'Yleinen koodi', C6: '  a &amp; b_x000D_\n_x005F_x000D_', D6: '16.7.2026 klo 13.00.33',
      A7: 4, B7: 'Yleinen koodi', C7: '1/2/2026', D7: '16.7.2026 klo 13.00.33',
    })
    expect(sheet).not.toMatch(/r="[A-Z]+2"|r="E\d+"|<f[ >]/)
  })
})
