import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { makeExcel } from '../src/excel'
import { enqueue, integrate, readLocal, recordIssue } from '../src/local'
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

  it('retains failed operations and atomically removes acknowledged ones', async () => {
    const saved = operation('0001', '6')
    const failed = operation('0002', '7')
    await enqueue('isolated', saved)
    await enqueue('isolated', failed)
    await recordIssue('isolated', failed, 'LIST_MISSING')
    await integrate('isolated', { ...empty, lists: [list], codes: [saved.row] }, [saved.id])
    const { snapshot, queue } = await readLocal('isolated')
    expect(queue).toEqual([{ ...failed, issue: 'LIST_MISSING' }])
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
    for (const cell of ['A1', 'A3', 'B3', 'C3', 'D3', 'A4', 'C4', 'D7']) {
      expect(sheet).toContain(`r="${cell}"`)
    }
    expect(sheet).not.toMatch(/r="[A-Z]+2"|r="E\d+"|<f[ >]/)
    expect(sheet.match(/<c\b[^>]*r="C[4-7]"[^>]*>/g)).toHaveLength(4)
    expect(sheet).toMatch(/<c\b[^>]*r="C4"[^>]*t="s"/)
    for (const value of ['Wilderness &amp; Safaris', 'Tyyppi', 'Koodi', 'Aika', '00001234567890123456',
      '=1+9', '1/2/2026', '16.7.2026 klo 13.00.33', 'a &amp; b_x000D_', '_x005F_x000D_']) {
      expect(strings).toContain(value)
    }
  })
})
