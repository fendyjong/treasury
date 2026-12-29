import { execFileSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { buildDbf, type RawField } from '../../../tests/fixtures/build-dbf'
import { DbfError, readDbf } from './dbf'

const NAME: RawField = { name: 'NAME', letter: 'C', length: 6 }
const AMOUNT: RawField = { name: 'AMOUNT', letter: 'N', length: 8, decimals: 2 }
const DAY: RawField = { name: 'DAY', letter: 'D', length: 8 }
const PAID: RawField = { name: 'PAID', letter: 'L', length: 1 }

/** A table of one field, VALUE, and one row. */
const tableOf = (letter: string, text: string) =>
  buildDbf([{ name: 'VALUE', letter, length: text.length }], [{ texts: [text] }])

const valueOf = (letter: string, text: string) => readDbf(tableOf(letter, text)).rows[0].values.VALUE

/** What the reader says about a file it refuses. */
function refusal(bytes: Uint8Array): string {
  try {
    readDbf(bytes)
  } catch (error) {
    expect(error).toBeInstanceOf(DbfError)
    return (error as DbfError).message
  }
  throw new Error('the file was read')
}

/** A sound table of two fields and two rows, its bytes changed by `damage`. The first row starts at byte 97. */
function damaged(damage: (bytes: Uint8Array) => Uint8Array | void): Uint8Array {
  const bytes = buildDbf([NAME, AMOUNT], [{ texts: ['Lamp  ', '   12.50'] }, { texts: ['Chair ', '  140.00'] }])
  return damage(bytes) ?? bytes
}

test('reads the fields and the rows of a table, and counts the deleted ones', () => {
  const table = readDbf(
    buildDbf(
      [NAME, AMOUNT, DAY, PAID],
      [
        { texts: ['Lamp  ', '   12.50', '20240229', 'T'] },
        { texts: ['Table ', '********', '20240231', 'x'], deleted: true },
        { texts: ['      ', '        ', '        ', '?'] },
      ]
    )
  )
  expect(table).toEqual({
    fields: [
      { name: 'NAME', type: 'text', length: 6, decimals: 0 },
      { name: 'AMOUNT', type: 'number', length: 8, decimals: 2 },
      { name: 'DAY', type: 'date', length: 8, decimals: 0 },
      { name: 'PAID', type: 'boolean', length: 1, decimals: 0 },
    ],
    rows: [
      { number: 1, values: { NAME: 'Lamp', AMOUNT: '12.50', DAY: '2024-02-29', PAID: true } },
      { number: 3, values: { NAME: '', AMOUNT: null, DAY: null, PAID: null } },
    ],
    deleted: 1,
  })
})

test.each<[string, string, string | boolean | null]>([
  ['C', '  Lamp', '  Lamp'],
  ['C', 'Lamp \0 \0', 'Lamp'],
  ['C', 'La\0mp ', 'La\0mp'],
  ['C', 'Lamp\t', 'Lamp\t'],
  ['C', '\0\0', ''],
  ['N', '  1250.50 ', '1250.50'],
  ['N', '0.10', '0.10'],
  ['N', '1234567890123456789', '1234567890123456789'],
  ['N', '-12', '-12'],
  ['N', '007', '007'],
  ['N', ' -.5', '-0.5'],
  ['N', '.5', '0.5'],
  ['N', '5.', '5'],
  ['D', '20000229', '2000-02-29'],
  ['D', '19991231', '1999-12-31'],
  ['D', '20230228', '2023-02-28'],
  ['D', '00010101', '0001-01-01'],
  ['L', 'T', true],
  ['L', 't', true],
  ['L', 'Y', true],
  ['L', 'y', true],
  ['L', 'F', false],
  ['L', 'f', false],
  ['L', 'N', false],
  ['L', 'n', false],
  ['L', ' ', null],
  ['L', '?', null],
])('reads %s %j as %j', (letter, text, value) => {
  expect(valueOf(letter, text)).toBe(value)
})

test.each([
  ...['-', '.', '-.', '+5', '- 5', '1 2', '1,5', '1.2.3', '1e3', 'abc', '****', '5\t', '\t5', '5\0', '5\xff'].map(
    (text) => ['N', text]
  ),
  ...['20240231', '20230229', '19000229', '20240431', '20241301', '20240001', '20240100', '00000101'].map((text) => [
    'D',
    text,
  ]),
  ...['2024 101', '2024-1-1', '0000000\0', '       1'].map((text) => ['D', text]),
  ...['x', '1', '\0', '*'].map((text) => ['L', text]),
])('refuses %s %j', (letter, text) => {
  const message = refusal(tableOf(letter, text))
  const type = { N: 'number', D: 'date', L: 'boolean' }[letter]
  expect(message).toBe(`row 1, field 1 "VALUE": the value is not a ${type}`)
})

test.each(
  [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31].map((days, index) => [String(index + 1).padStart(2, '0'), days])
)('month %s of 2024 ends on day %i', (month, days) => {
  expect(valueOf('D', `2024${month}${days}`)).toBe(`2024-${month}-${days}`)
  expect(refusal(tableOf('D', `2024${month}${Number(days) + 1}`))).toContain('is not a date')
})

test('a refusal names the row by its place in the file and the field, and never holds the value', () => {
  const rows = [{ texts: ['Lamp  ', '    1.00'], deleted: true }, { texts: ['Chair ', '  98x765'] }]
  const message = refusal(buildDbf([NAME, AMOUNT], rows))
  expect(message).toBe('row 2, field 2 "AMOUNT": the value is not a number')
})

test('reads a text field longer than 255', () => {
  const text = 'ab'.repeat(150)
  const { fields, rows } = readDbf(
    buildDbf([{ name: 'NOTE', letter: 'C', length: 300 }, PAID], [{ texts: [text, 'T'] }])
  )
  expect(fields[0]).toEqual({ name: 'NOTE', type: 'text', length: 300, decimals: 0 })
  expect(rows[0].values).toEqual({ NOTE: text, PAID: true })
})

test('reads a table whose header and number of rows each take more than one byte', () => {
  const fields = Array.from({ length: 8 }, (_, index) => ({ name: `F${index + 1}`, letter: 'N', length: 5 }))
  const last = 65_537
  const raw = Array.from({ length: last }, (_, index) => ({ texts: fields.map(() => String(index + 1).padStart(5)) }))
  const { rows } = readDbf(buildDbf(fields, raw))
  expect(rows).toHaveLength(last)
  expect(rows[last - 1]).toEqual({
    number: last,
    values: Object.fromEntries(fields.map((field) => [field.name, String(last)])),
  })
})

test('a field of length 13 does not end the list of fields', () => {
  const { rows } = readDbf(
    buildDbf([{ name: 'CODE', letter: 'C', length: 13 }, PAID], [{ texts: ['A'.repeat(13), 'F'] }])
  )
  expect(rows[0].values).toEqual({ CODE: 'A'.repeat(13), PAID: false })
})

test('reads the bytes 0x80 to 0xFF in code page 437', () => {
  const bytes = Array.from({ length: 128 }, (_, index) => String.fromCharCode(0x80 + index)).join('')
  const characters =
    'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐' +
    '└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00A0'
  expect(valueOf('C', bytes + 'x')).toBe(characters + 'x')
  expect(valueOf('C', 'x\xff  ')).toBe('x\u00A0')
})

test('reads a field name like a text, up to its first zero byte', () => {
  const fields = [
    { ...PAID, name: 'CAF\x82' },
    { ...PAID, name: 'A\0B' },
    { ...PAID, name: 'ELEVENCHARS' },
    { ...PAID, name: 'Paid ' },
  ]
  const names = readDbf(buildDbf(fields, [])).fields.map((field) => field.name)
  expect(names).toEqual(['CAFé', 'A', 'ELEVENCHARS', 'Paid'])
})

test('an empty table has no rows', () => {
  expect(readDbf(buildDbf([PAID], []))).toEqual({
    fields: [{ name: 'PAID', type: 'boolean', length: 1, decimals: 0 }],
    rows: [],
    deleted: 0,
  })
})

test('reads a file without its end mark, and ignores what follows the mark', () => {
  const sound = damaged(() => {})
  expect(readDbf(sound.subarray(0, -1))).toEqual(readDbf(sound))
  expect(readDbf(Uint8Array.from([...sound, 1, 2, 3]))).toEqual(readDbf(sound))
})

test('ignores the bytes of the header that the format gives no meaning', () => {
  const sound = damaged(() => {})
  const filled = damaged((bytes) => {
    bytes.fill(0xff, 1, 4)
    bytes.fill(0xff, 12, 32)
    for (const field of [32, 64]) {
      bytes.fill(0xff, field + 12, field + 16)
      bytes.fill(0xff, field + 18, field + 32)
    }
  })
  expect(readDbf(filled)).toEqual(readDbf(sound))
})

test('the first row starts where the header says, not where the list of fields ends', () => {
  const sound = damaged(() => {})
  const longer = Uint8Array.from([...sound.subarray(0, 97), 0, 0, ...sound.subarray(97)])
  longer[8] += 2
  expect(readDbf(longer)).toEqual(readDbf(sound))
})

test('reads bytes that lie inside a larger buffer', () => {
  const sound = damaged(() => {})
  const larger = Uint8Array.from([9, 9, 9, ...sound])
  expect(readDbf(larger.subarray(3))).toEqual(readDbf(sound))
})

const NOT_A_TABLE = 'this is not a dBase III table without memo fields'

test.each<[string, Uint8Array, string]>([
  ['an empty file', new Uint8Array(), NOT_A_TABLE],
  ['a file shorter than 32 bytes', damaged((bytes) => bytes.subarray(0, 31)), NOT_A_TABLE],
  ['a table with memo fields', damaged((bytes) => void (bytes[0] = 0x83)), NOT_A_TABLE],
  [
    'a header longer than the file',
    damaged((bytes) => bytes.subarray(0, 96)),
    'the header is damaged: it is longer than the file',
  ],
  [
    'a list of fields without an end',
    damaged((bytes) => void (bytes[96] = 0)),
    'the header is damaged: its list of fields has no end',
  ],
  [
    'a list of fields that ends after the header',
    damaged((bytes) => void (bytes[8] = 96)),
    'the header is damaged: its list of fields has no end',
  ],
  ['no field', buildDbf([], []), 'the table has no fields'],
  ['a field without a name', buildDbf([PAID, { ...NAME, name: '' }], []), 'field 2 has no name'],
  ['a name of spaces only', buildDbf([{ ...NAME, name: '   ' }], []), 'field 1 has no name'],
  [
    'a name that occurs twice',
    buildDbf([PAID, NAME, { ...DAY, name: 'PAID ' }], []),
    'field 3 "PAID" has the name of an earlier field',
  ],
  [
    'a type the format does not have',
    buildDbf([{ ...NAME, letter: 'M' }], []),
    'field 1 "NAME" is not of the type C, N, D or L',
  ],
  ['a date that is not 8 long', buildDbf([{ ...DAY, length: 6 }], []), 'field 1 "DAY" cannot be 6 long'],
  ['a yes or no that is not 1 long', buildDbf([{ ...PAID, length: 2 }], []), 'field 1 "PAID" cannot be 2 long'],
  ['a text of length 0', buildDbf([{ ...NAME, length: 0 }], []), 'field 1 "NAME" cannot be 0 long'],
  ['a number of length 0', buildDbf([{ ...AMOUNT, length: 0 }], []), 'field 1 "AMOUNT" cannot be 0 long'],
  [
    'fields that do not fill a row',
    damaged((bytes) => void (bytes[10] = 16)),
    'the header gives rows of 16 bytes, but its fields make rows of 15',
  ],
  [
    'a last row cut short',
    damaged((bytes) => bytes.subarray(0, -2)),
    'the file ends too early: rows in the header: 2, whole rows: 1',
  ],
  [
    'more rows than the header gives',
    damaged((bytes) => void (bytes[4] = 1)),
    'there is more data than the header says',
  ],
  [
    'a row without a mark',
    damaged((bytes) => void (bytes[97 + 15] = 0x41)),
    'row 2 is marked neither as one that counts nor as deleted',
  ],
])('refuses %s', (_, bytes, message) => {
  expect(refusal(bytes)).toBe(message)
})

test('plain Node loads the reader', () => {
  execFileSync(process.execPath, ['src/modules/import/dbf.ts'], { stdio: 'pipe' })
})

test('the builder refuses what does not fit: a text, a character, and a number in the header', () => {
  expect(() => buildDbf([NAME], [{ texts: ['Lamp'] }])).toThrow('row 1')
  expect(() => buildDbf([PAID], [{ texts: [] }])).toThrow('row 1')
  expect(() => buildDbf([PAID], [{ texts: ['€'] }])).toThrow('one byte')
  const unfit = [{ length: 300 }, { decimals: 300 }, { letter: 'C', length: 70_000 }, { length: 2.5 }]
  for (const wrong of unfit) expect(() => buildDbf([{ ...AMOUNT, ...wrong }], [])).toThrow('does not fit')
})
