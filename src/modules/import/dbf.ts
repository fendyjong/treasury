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
