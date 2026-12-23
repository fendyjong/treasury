# Reader for the old program's dBase tables: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A function that takes the bytes of one dBase III table file and gives back its fields and its rows as typed values, or refuses the file and says why.

**Architecture:** One module without imports, `src/modules/import/dbf.ts`: it checks the header, then the list of fields, then the rows, and throws at the first thing that breaks the format. A builder in `tests/fixtures/` makes the bytes of invented tables; the tests read those, and damage them for the error paths.

**Tech Stack:** TypeScript 6 (only what can be erased), Vitest.

**Spec:** https://github.com/fendyjong/treasury/issues/14#issuecomment-8002388492 (version 4)

## Global Constraints

- Spec check: 0 mismatches the code settles, 1 decisions, at 3b0fc1c
- Spec decision: §3 has a field's name decoded "as text is in §4", §2 gives it "as it is in the file"; whether spaces at its end stay was open — decided: they are taken off as in a text, so a name of only spaces is empty and refused, and "AB" and "AB " are the same name twice; nothing else about a name is changed (brainstormer, spec amendment 1, version 3)
- The repository is public: invented examples only. No table file, name or figure from real books in code, tests, commits or reports. Nothing outside this worktree is opened for examples.
- Files: `src/modules/import/dbf.ts`, `src/modules/import/dbf.test.ts` and `tests/fixtures/build-dbf.ts`. No other file is changed: no migration, no screen, no screen text, no new library. The files under `docs/circuit/` are not edited, except for one line of `docs/circuit/sectors/import.md` in the sweep (allowed by the brainstormer and the director).
- The reader is a module of our own, about a hundred lines. It uses nothing but the language itself and only TypeScript that can be erased, reads nothing from disk, writes nothing and prints nothing.
- The exports are exactly `DbfField`, `DbfValue`, `DbfRow`, `DbfTable`, `DbfError` and `readDbf(bytes: Uint8Array): DbfTable`.
- A number is given as decimal text, never as a JavaScript number; a date as the text `YYYY-MM-DD`; text is read in DOS code page 437, always.
- A file that breaks the format anywhere is refused whole with a `DbfError` that names the row and the field. The message never holds a value from the file; a field's name is not a value and is named.
- Rows marked as deleted are left out and counted; their values are not read.
- Only the byte `0x20`, and for text also `0x00` at the end, is taken off a value: no tab, no line end and no `0xFF`, so JavaScript's `trim` is not used.
- The builder has no code page table and pads nothing: each character of a raw text becomes one byte, and it throws when a text is not as long as its field or a number does not fit its bytes (spec amendment 2).
- Not in this issue: which tables are read and what they mean (#6), memo fields, index files, settings files, writing table files outside the tests, any other code page.

**How the task gives a file:** a line ``File `<path>`:`` is followed by a fenced block with the file's full content. Step 1 has the script that takes it over exactly; nothing is retyped. The code was run before this plan was written, and its tests caught 33 faults put into the reader on purpose, so a failure points to a step that was missed.

**While a lap runs:** the machine is under heavy load. Run only the commands a task names, with a timeout of at least five minutes. Nobody runs `npm run check` during a lap.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the reader, its builder and its tests are one deliverable: none can be tested without the others |
| 2 | 2 | the sweep: its items share the test file |

---

### Task 1: The reader, the builder of invented tables, and the tests

**Files:**
- Create: `src/modules/import/dbf.ts`
- Create: `src/modules/import/dbf.test.ts`
- Create: `tests/fixtures/build-dbf.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: `readDbf(bytes: Uint8Array): DbfTable` with the types `DbfField`, `DbfValue`, `DbfRow`, `DbfTable` and the class `DbfError`, for #6; `buildDbf(fields: RawField[], rows: RawRow[]): Uint8Array` with the types `RawField` and `RawRow`, for the tests of this issue and of #6.

- [ ] **Step 1: Write the builder, the tests and a stub of the reader**

Take the three files over with this script, run in the worktree's root. `BRIEF` is the full path of this brief (`export BRIEF=...`); `with-stub` writes the stub in place of the reader.

```bash
cat > "$(dirname "$BRIEF")/take.py" <<'PY'
import os, re, sys
brief, stub = open(sys.argv[1], encoding='utf-8').read(), sys.argv[2] == 'with-stub'
for kind, path, content in re.findall(r'^(File|Stub) `([^`]+)`:\n\n```ts\n(.*?)^```$', brief, re.S | re.M):
    if path.endswith('/dbf.ts') and (kind == 'Stub') != stub:
        continue
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'w', encoding='utf-8').write(content)
    print(kind, path)
PY
python3 "$(dirname "$BRIEF")/take.py" "$BRIEF" with-stub
```

Expected: `Stub src/modules/import/dbf.ts`, `File src/modules/import/dbf.test.ts` and `File tests/fixtures/build-dbf.ts`, in some order.

File `tests/fixtures/build-dbf.ts`:

```ts
export type RawField = { name: string; letter: string; length: number; decimals?: number }
export type RawRow = { texts: string[]; deleted?: boolean }

/**
 * The bytes of an invented dBase III table. Each character becomes one byte, its code from 0 to 255, and nothing is
 * padded: a text is already as long as its field. The fields are not checked, so a test can ask for a wrong one.
 */
export function buildDbf(fields: RawField[], rows: RawRow[]): Uint8Array {
  const headerLength = 32 + 32 * fields.length + 1
  const rowLength = fields.reduce((sum, field) => sum + field.length, 1)
  const start = '\x03' + zeros(3) + uint(rows.length, 4) + uint(headerLength, 2) + uint(rowLength, 2) + zeros(20)
  const list = fields.map(({ name, letter, length, decimals = 0 }) => {
    if (name.length > 11) throw new Error(`the name ${name} is longer than 11`)
    // The length of a long text field runs on into the byte of the decimals.
    const size = letter === 'C' ? uint(length, 2) : uint(length, 1) + uint(decimals, 1)
    return name.padEnd(11, '\0') + letter + zeros(4) + size + zeros(14)
  })
  const data = rows.map(({ texts, deleted }, index) => {
    if (texts.length !== fields.length || texts.some((text, i) => text.length !== fields[i].length)) {
      throw new Error(`row ${index + 1}: each field needs one text, as long as the field`)
    }
    return (deleted ? '*' : ' ') + texts.join('')
  })

  return Uint8Array.from([start, ...list, '\r', ...data, '\x1a'].join(''), (character) => {
    const code = character.charCodeAt(0)
    if (code > 255) throw new Error(`${character} is not one byte`)
    return code
  })
}

const zeros = (count: number) => '\0'.repeat(count)

/** A whole number as `size` characters, the lowest byte first. */
const uint = (value: number, size: number) =>
  Array.from({ length: size }, (_, place) => String.fromCharCode(Math.floor(value / 256 ** place) % 256)).join('')
```

File `src/modules/import/dbf.test.ts`:

```ts
import { execFileSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { buildDbf, type RawField } from '../../../tests/fixtures/build-dbf'
import { DbfError, readDbf } from './dbf'

const NAME: RawField = { name: 'NAME', letter: 'C', length: 6 }
const AMOUNT: RawField = { name: 'AMOUNT', letter: 'N', length: 8, decimals: 2 }
const DAY: RawField = { name: 'DAY', letter: 'D', length: 8 }
const PAID: RawField = { name: 'PAID', letter: 'L', length: 1 }

/** The one value of a table of one field and one row. */
function valueOf(letter: string, text: string) {
  const { rows } = readDbf(buildDbf([{ name: 'VALUE', letter, length: text.length }], [{ texts: [text] }]))
  return rows[0].values.VALUE
}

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
  const message = refusal(buildDbf([{ name: 'VALUE', letter, length: text.length }], [{ texts: [text] }]))
  const type = { N: 'number', D: 'date', L: 'boolean' }[letter]
  expect(message).toBe(`row 1, field 1 "VALUE": the value is not a ${type}`)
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

test('the builder refuses a text that is not as long as its field, and a character that is not one byte', () => {
  expect(() => buildDbf([NAME], [{ texts: ['Lamp'] }])).toThrow('row 1')
  expect(() => buildDbf([PAID], [{ texts: [] }])).toThrow('row 1')
  expect(() => buildDbf([PAID], [{ texts: ['€'] }])).toThrow('one byte')
})
```

Stub `src/modules/import/dbf.ts`:

```ts
export type DbfField = { name: string; type: 'text' | 'number' | 'date' | 'boolean'; length: number; decimals: number }
export type DbfValue = string | boolean | null
export type DbfRow = { number: number; values: Record<string, DbfValue> }
export type DbfTable = { fields: DbfField[]; rows: DbfRow[]; deleted: number }
export class DbfError extends Error {}

// An enum cannot be erased, so plain Node refuses this file; and no two calls agree, so no comparison passes.
enum Stub {
  First = 1,
}
let calls: number = Stub.First
export function readDbf(bytes: Uint8Array): DbfTable {
  return { fields: [], rows: [], deleted: bytes.length + calls++ }
}
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npm test -- src/modules/import`
Expected: 88 failed, 1 passed. The one that passes tests the builder, which is finished. The test `plain Node loads the reader` fails with `TypeScript enum is not supported in strip-only mode`; the others fail on their own assertion or with `the file was read`.

- [ ] **Step 3: Write the reader**

Run: `python3 "$(dirname "$BRIEF")/take.py" "$BRIEF" with-reader`, then `rm "$(dirname "$BRIEF")/take.py"`.

File `src/modules/import/dbf.ts`:

```ts
/**
 * Reads a table file of the old accounting program, a dBase III table, and knows nothing of what the table means.
 * It imports nothing and holds only TypeScript that can be erased, so plain Node loads it as well as the app does.
 */

export type DbfField = { name: string; type: 'text' | 'number' | 'date' | 'boolean'; length: number; decimals: number }
export type DbfValue = string | boolean | null
export type DbfRow = { number: number; values: Record<string, DbfValue> }
export type DbfTable = { fields: DbfField[]; rows: DbfRow[]; deleted: number }

/** The file is refused. The message may end up in a log, so it never holds a value from the file. */
export class DbfError extends Error {}

const TYPES: Record<string, DbfField['type'] | undefined> = { C: 'text', N: 'number', D: 'date', L: 'boolean' }

/** The characters of the bytes 0x80 to 0xFF in DOS code page 437. */
const HIGH_CHARACTERS =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00A0'

/** Every field and row of the table, or a DbfError: a file that breaks the format anywhere is refused whole. */
export function readDbf(bytes: Uint8Array): DbfTable {
  if (bytes.length < 32 || bytes[0] !== 0x03) {
    throw new DbfError('this is not a dBase III table without memo fields')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const rowCount = view.getUint32(4, true)
  const headerLength = view.getUint16(8, true)
  const rowLength = view.getUint16(10, true)
  if (headerLength > bytes.length) throw new DbfError('the header is damaged: it is longer than the file')

  const fields = readFields(bytes.subarray(0, headerLength))
  const fieldsLength = fields.reduce((sum, field) => sum + field.length, 1)
  if (fieldsLength !== rowLength) {
    throw new DbfError(`the header gives rows of ${rowLength} bytes, but its fields make rows of ${fieldsLength}`)
  }

  const wholeRows = Math.floor((bytes.length - headerLength) / rowLength)
  if (wholeRows < rowCount) {
    throw new DbfError(`the file ends too early: rows in the header: ${rowCount}, whole rows: ${wholeRows}`)
  }
  const end = headerLength + rowCount * rowLength
  if (end < bytes.length && bytes[end] !== 0x1a) {
    throw new DbfError('there is more data than the header says')
  }

  const rows: DbfRow[] = []
  for (let number = 1; number <= rowCount; number++) {
    const start = headerLength + (number - 1) * rowLength
    const mark = bytes[start]
    if (mark === 0x2a) continue
    if (mark !== 0x20) throw new DbfError(`row ${number} is marked neither as one that counts nor as deleted`)

    let at = start + 1
    const values = fields.map((field, index) => {
      const value = readValue(field.type, bytes.subarray(at, at + field.length))
      at += field.length
      if (value === undefined) {
        throw new DbfError(`row ${number}, ${fieldLabel(index, field.name)}: the value is not a ${field.type}`)
      }
      return [field.name, value] as const
    })
    rows.push({ number, values: Object.fromEntries(values) })
  }
  return { fields, rows, deleted: rowCount - rows.length }
}

function readFields(header: Uint8Array): DbfField[] {
  let end = 32
  while (end < header.length && header[end] !== 0x0d) end += 32
  if (end >= header.length) throw new DbfError('the header is damaged: its list of fields has no end')
  if (end === 32) throw new DbfError('the table has no fields')

  const fields: DbfField[] = []
  for (let at = 32; at < end; at += 32) {
    const nameBytes = header.subarray(at, at + 11)
    const nameEnd = nameBytes.indexOf(0)
    const name = decode(nameEnd < 0 ? nameBytes : nameBytes.subarray(0, nameEnd))
    const type = TYPES[String.fromCharCode(header[at + 11])]
    const [low, high] = header.subarray(at + 16, at + 18)
    const label = fieldLabel(fields.length, name)

    if (name === '') throw new DbfError(`${label} has no name`)
    if (fields.some((field) => field.name === name)) throw new DbfError(`${label} has the name of an earlier field`)
    if (type === undefined) throw new DbfError(`${label} is not of the type C, N, D or L`)
    // The length of a long text field runs on into the byte that holds the decimals of a number.
    const length = type === 'text' ? low + 256 * high : low
    if (length === 0 || (type === 'date' && length !== 8) || (type === 'boolean' && length !== 1)) {
      throw new DbfError(`${label} cannot be ${length} long`)
    }
    fields.push({ name, type, length, decimals: type === 'text' ? 0 : high })
  }
  return fields
}

/** The field's place, counted from 1, and its name when it has one; quoted, since a damaged name can hold anything. */
function fieldLabel(index: number, name: string): string {
  return `field ${index + 1}${name && ` ${JSON.stringify(name)}`}`
}

/** The value of one field, null when it is empty, or undefined when it does not have the form of its type. */
function readValue(type: DbfField['type'], bytes: Uint8Array): DbfValue | undefined {
  if (type === 'text') return decode(bytes)
  const raw = String.fromCharCode(...bytes)
  if (type === 'number') return readNumber(raw)
  if (type === 'date') return readDate(raw)
  if ('TtYy'.includes(raw)) return true
  if ('FfNn'.includes(raw)) return false
  return ' ?'.includes(raw) ? null : undefined
}

/** Decimal text and never a JavaScript number, so that no amount is rounded. */
function readNumber(raw: string): string | null | undefined {
  if (/^ *$/.test(raw)) return null
  const [, sign, whole, fraction] = /^ *(-?)(\d*)(?:\.(\d*))? *$/.exec(raw) ?? []
  if (!whole && !fraction) return undefined
  return sign + (whole || '0') + (fraction ? `.${fraction}` : '')
}

function readDate(raw: string): string | null | undefined {
  if (/^ {8}$/.test(raw)) return null
  if (!/^\d{8}$/.test(raw)) return undefined
  const [year, month, day] = [raw.slice(0, 4), raw.slice(4, 6), raw.slice(6)]
  const leap = Number(year) % 4 === 0 && (Number(year) % 100 !== 0 || Number(year) % 400 === 0)
  // Undefined for a month that does not exist, and then no day is in it.
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][Number(month) - 1]
  const real = year !== '0000' && Number(day) >= 1 && Number(day) <= days
  return real ? `${year}-${month}-${day}` : undefined
}

/** Text without the spaces and zero bytes at its end. `trimEnd` would take more, 0xFF among it. */
function decode(bytes: Uint8Array): string {
  let end = bytes.length
  while (end > 0 && (bytes[end - 1] === 0x20 || bytes[end - 1] === 0)) end--
  return Array.from(bytes.subarray(0, end), (byte) =>
    byte < 0x80 ? String.fromCharCode(byte) : HIGH_CHARACTERS[byte - 0x80]
  ).join('')
}
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `npm test -- src/modules/import`
Expected: 89 passed.

- [ ] **Step 5: Lint and type check**

Run: `npx eslint src/modules/import tests/fixtures && npx prettier --check src/modules/import tests/fixtures && npm run typecheck`
Expected: all three exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/modules/import/dbf.ts src/modules/import/dbf.test.ts tests/fixtures/build-dbf.ts
git commit -m "feat: read the old program's dBase tables (#14)"
```

## Sweep

From full-branch review #1 at 5338a0a, as spec amendment 2 (version 4) has it: one must-fix (a false line in the circuit) and two sweep items (the builder wraps numbers; the tests miss long headers, many rows and the ends of months).

### Task 2: The builder refuses numbers that do not fit, the tests close their gaps, and the circuit's line is true

**Files:**
- Modify: `tests/fixtures/build-dbf.ts`
- Modify: `src/modules/import/dbf.test.ts`
- Modify: `docs/circuit/sectors/import.md`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: `buildDbf` and `readDbf` from Task 1.
- Produces: `buildDbf` with the same signature; it throws `<value> does not fit in <size> bytes` for a length, decimals, row length, header length or number of rows that is too large, below zero or not whole.

`src/modules/import/dbf.ts` is right as it stands and is not changed; Step 4 changes it for a moment and puts it back.

A line ``Patch `<name>`:`` is followed by a fenced diff against the branch after Task 1. This script writes both diffs beside the brief; `BRIEF` is the full path of this brief and is set again in every shell call that uses it. Nothing is retyped.

```bash
python3 - "$BRIEF" <<'PY'
import os, re, sys
brief = open(sys.argv[1], encoding='utf-8').read()
for name, diff in re.findall(r'^Patch `([^`]+)`:\n\n```diff\n(.*?)^```$', brief, re.S | re.M):
    open(os.path.join(os.path.dirname(sys.argv[1]), name), 'w', encoding='utf-8').write(diff)
    print(name)
PY
```

Expected: `tests.patch` and `rest.patch`.

- [ ] **Step 1: Change the tests**

Run: `git apply "$(dirname "$BRIEF")/tests.patch"`

Patch `tests.patch`:

```diff
diff --git a/src/modules/import/dbf.test.ts b/src/modules/import/dbf.test.ts
index d6754fa..6ca7045 100644
--- a/src/modules/import/dbf.test.ts
+++ b/src/modules/import/dbf.test.ts
@@ -8,11 +8,11 @@ const AMOUNT: RawField = { name: 'AMOUNT', letter: 'N', length: 8, decimals: 2 }
 const DAY: RawField = { name: 'DAY', letter: 'D', length: 8 }
 const PAID: RawField = { name: 'PAID', letter: 'L', length: 1 }
 
-/** The one value of a table of one field and one row. */
-function valueOf(letter: string, text: string) {
-  const { rows } = readDbf(buildDbf([{ name: 'VALUE', letter, length: text.length }], [{ texts: [text] }]))
-  return rows[0].values.VALUE
-}
+/** A table of one field, VALUE, and one row. */
+const tableOf = (letter: string, text: string) =>
+  buildDbf([{ name: 'VALUE', letter, length: text.length }], [{ texts: [text] }])
+
+const valueOf = (letter: string, text: string) => readDbf(tableOf(letter, text)).rows[0].values.VALUE
 
 /** What the reader says about a file it refuses. */
 function refusal(bytes: Uint8Array): string {
@@ -73,6 +73,7 @@ test.each<[string, string, string | boolean | null]>([
   ['N', '5.', '5'],
   ['D', '20000229', '2000-02-29'],
   ['D', '19991231', '1999-12-31'],
+  ['D', '20230228', '2023-02-28'],
   ['D', '00010101', '0001-01-01'],
   ['L', 'T', true],
   ['L', 't', true],
@@ -99,11 +100,18 @@ test.each([
   ...['2024 101', '2024-1-1', '0000000\0', '       1'].map((text) => ['D', text]),
   ...['x', '1', '\0', '*'].map((text) => ['L', text]),
 ])('refuses %s %j', (letter, text) => {
-  const message = refusal(buildDbf([{ name: 'VALUE', letter, length: text.length }], [{ texts: [text] }]))
+  const message = refusal(tableOf(letter, text))
   const type = { N: 'number', D: 'date', L: 'boolean' }[letter]
   expect(message).toBe(`row 1, field 1 "VALUE": the value is not a ${type}`)
 })
 
+test.each(
+  [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31].map((days, index) => [String(index + 1).padStart(2, '0'), days])
+)('month %s of 2024 ends on day %i', (month, days) => {
+  expect(valueOf('D', `2024${month}${days}`)).toBe(`2024-${month}-${days}`)
+  expect(refusal(tableOf('D', `2024${month}${Number(days) + 1}`))).toContain('is not a date')
+})
+
 test('a refusal names the row by its place in the file and the field, and never holds the value', () => {
   const rows = [{ texts: ['Lamp  ', '    1.00'], deleted: true }, { texts: ['Chair ', '  98x765'] }]
   const message = refusal(buildDbf([NAME, AMOUNT], rows))
@@ -119,6 +127,18 @@ test('reads a text field longer than 255', () => {
   expect(rows[0].values).toEqual({ NOTE: text, PAID: true })
 })
 
+test('reads a table whose header and number of rows each take more than one byte', () => {
+  const fields = Array.from({ length: 8 }, (_, index) => ({ name: `F${index + 1}`, letter: 'N', length: 5 }))
+  const last = 65_537
+  const raw = Array.from({ length: last }, (_, index) => ({ texts: fields.map(() => String(index + 1).padStart(5)) }))
+  const { rows } = readDbf(buildDbf(fields, raw))
+  expect(rows).toHaveLength(last)
+  expect(rows[last - 1]).toEqual({
+    number: last,
+    values: Object.fromEntries(fields.map((field) => [field.name, String(last)])),
+  })
+})
+
 test('a field of length 13 does not end the list of fields', () => {
   const { rows } = readDbf(
     buildDbf([{ name: 'CODE', letter: 'C', length: 13 }, PAID], [{ texts: ['A'.repeat(13), 'F'] }])
@@ -252,8 +272,10 @@ test('plain Node loads the reader', () => {
   execFileSync(process.execPath, ['src/modules/import/dbf.ts'], { stdio: 'pipe' })
 })
 
-test('the builder refuses a text that is not as long as its field, and a character that is not one byte', () => {
+test('the builder refuses what does not fit: a text, a character, and a number in the header', () => {
   expect(() => buildDbf([NAME], [{ texts: ['Lamp'] }])).toThrow('row 1')
   expect(() => buildDbf([PAID], [{ texts: [] }])).toThrow('row 1')
   expect(() => buildDbf([PAID], [{ texts: ['€'] }])).toThrow('one byte')
+  const unfit = [{ length: 300 }, { decimals: 300 }, { letter: 'C', length: 70_000 }, { length: 2.5 }]
+  for (const wrong of unfit) expect(() => buildDbf([{ ...AMOUNT, ...wrong }], [])).toThrow('does not fit')
 })
```

- [ ] **Step 2: Run the tests to see the builder's fail**

Run: `npm test -- src/modules/import`
Expected: 1 failed, 102 passed. `the builder refuses what does not fit: a text, a character, and a number in the header` fails with `expected [Function] to throw an error`: the builder wraps the number and says nothing.

- [ ] **Step 3: Change the builder and the circuit's line, and run the tests to see them pass**

Run: `git apply "$(dirname "$BRIEF")/rest.patch"`, then `npm test -- src/modules/import`
Expected: 103 passed.

Patch `rest.patch`:

```diff
diff --git a/docs/circuit/sectors/import.md b/docs/circuit/sectors/import.md
index b733ecb..8896e58 100644
--- a/docs/circuit/sectors/import.md
+++ b/docs/circuit/sectors/import.md
@@ -8,6 +8,6 @@ Bringing in the books kept in the old accounting program, whose data files are d
 
 ## How it is built
 
-- Reading a table file and knowing what it means are two parts: `src/modules/import/dbf.ts` reads any dBase III table and knows nothing of the books. (#14)
+- Reading a table file and knowing what it means are two parts: `src/modules/import/dbf.ts` reads any dBase III table without memo fields and knows nothing of the books. (#14)
 - A damaged table file is refused whole, never read in part, and the error message holds no value from the file. (#14)
 - Amounts leave the reader as decimal text, never as JavaScript numbers. (#14)
diff --git a/tests/fixtures/build-dbf.ts b/tests/fixtures/build-dbf.ts
index af7ef54..2b12673 100644
--- a/tests/fixtures/build-dbf.ts
+++ b/tests/fixtures/build-dbf.ts
@@ -3,7 +3,8 @@ export type RawRow = { texts: string[]; deleted?: boolean }
 
 /**
  * The bytes of an invented dBase III table. Each character becomes one byte, its code from 0 to 255, and nothing is
- * padded: a text is already as long as its field. The fields are not checked, so a test can ask for a wrong one.
+ * padded: a text is already as long as its field. Of a field only the numbers are checked, that they fit their bytes, so a
+ * test can ask for a wrong one.
  */
 export function buildDbf(fields: RawField[], rows: RawRow[]): Uint8Array {
   const headerLength = 32 + 32 * fields.length + 1
@@ -32,5 +33,10 @@ export function buildDbf(fields: RawField[], rows: RawRow[]): Uint8Array {
 const zeros = (count: number) => '\0'.repeat(count)
 
 /** A whole number as `size` characters, the lowest byte first. */
-const uint = (value: number, size: number) =>
-  Array.from({ length: size }, (_, place) => String.fromCharCode(Math.floor(value / 256 ** place) % 256)).join('')
+function uint(value: number, size: number): string {
+  if (!Number.isInteger(value) || value < 0 || value >= 256 ** size) {
+    throw new Error(`${value} does not fit in ${size} bytes`)
+  }
+  const bytes = Array.from({ length: size }, (_, place) => Math.floor(value / 256 ** place) % 256)
+  return String.fromCharCode(...bytes)
+}
```

- [ ] **Step 4: Prove that the other new tests can fail**

The reader is right, so they pass at once. Put each fault into `src/modules/import/dbf.ts`, run `npm test -- src/modules/import`, note the names of the failing tests, and restore the file with `git checkout -- src/modules/import/dbf.ts` before the next.

| Fault | Command | Expected |
|---|---|---|
| one byte of the header's length | `sed -i 's/view.getUint16(8, true)/bytes[8]/' src/modules/import/dbf.ts` | only `reads a table whose header and number of rows each take more than one byte` fails |
| two bytes of the number of rows | `sed -i 's/view.getUint32(4, true)/view.getUint16(4, true)/' src/modules/import/dbf.ts` | the same test only |
| wrong month lengths | `sed -i 's/leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31/leap ? 30 : 28, 31, 30, 31, 31, 31, 31, 31, 31, 31, 31/' src/modules/import/dbf.ts` | `month 02`, `month 06`, `month 09` and `month 11 of 2024 ends on day …` fail |

At the end `git diff --stat -- src/modules/import/dbf.ts` prints nothing.

- [ ] **Step 5: Lint and type check**

Run: `npx eslint src/modules/import tests/fixtures && npx prettier --check src/modules/import tests/fixtures && npm run typecheck`
Expected: all three exit 0.

- [ ] **Step 6: Commit**

```bash
rm "$(dirname "$BRIEF")/tests.patch" "$(dirname "$BRIEF")/rest.patch"
git add tests/fixtures/build-dbf.ts src/modules/import/dbf.test.ts docs/circuit/sectors/import.md
git commit -m "test: refuse what does not fit a table, and read a large one (#14)"
```
