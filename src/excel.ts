import writeExcelFile from 'write-excel-file/browser'
import { formatTime, ordered, type List, type Code } from './model'

// SpreadsheetML uses _xHHHH_ for control characters in cell text.
function excelText(value: string) {
  if (value.length > 32767) throw new RangeError('excelLimit')
  return value.replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_')
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x84\x86-\x9f\ufffd-\uffff\ufdd0-\ufdef]/g,
      char => '_x' + char.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase() + '_')
}

export function makeExcel(list: List, codes: Code[], typeLabel: string) {
  if (codes.length > 1048573) throw new RangeError('excelLimit')
  return writeExcelFile([
    [{ value: excelText(list.name), fontWeight: 'bold', fontSize: 15 }],
    [],
    ['#', 'Tyyppi', 'Koodi', 'Aika'].map(value => ({ value, fontWeight: 'bold' as const })),
    ...ordered(codes).map((row, index) => [
      index + 1, typeLabel, { value: excelText(row.code), type: String, format: '@' }, formatTime(row.scanned_at),
    ]),
  ], {
    sheet: 'Code Scanner',
    columns: [{ width: 8 }, { width: 24 }, { width: 48 }, { width: 28 }],
  }).toBlob()
}
