export type RawField = { name: string; letter: string; length: number; decimals?: number }
export type RawRow = { texts: string[]; deleted?: boolean }

/**
 * The bytes of an invented dBase III table. Each character becomes one byte, its code from 0 to 255, and nothing is
 * padded: a text is already as long as its field. Of a field only the numbers are checked, that they fit their bytes, so a
 * test can ask for a wrong one.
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
function uint(value: number, size: number): string {
  if (!Number.isInteger(value) || value < 0 || value >= 256 ** size) {
    throw new Error(`${value} does not fit in ${size} bytes`)
  }
  const bytes = Array.from({ length: size }, (_, place) => Math.floor(value / 256 ** place) % 256)
  return String.fromCharCode(...bytes)
}
