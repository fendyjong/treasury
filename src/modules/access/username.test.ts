import { expect, test } from 'vitest'
import { cleanName, cleanUsername } from './username'

test.each([
  ['  Budi.S-1_x ', 'budi.s-1_x'],
  ['abc', 'abc'],
  ['a'.repeat(32), 'a'.repeat(32)],
  ['ab', null],
  ['a'.repeat(33), null],
  ['a b c', null],
  ['büdi', null],
  ['', null],
])('the user name %j becomes %j', (typed, username) => {
  expect(cleanUsername(typed)).toBe(username)
})

test.each([
  ['  Contoh Satu ', 'Contoh Satu'],
  ['名', '名'],
  ['😀'.repeat(100), '😀'.repeat(100)],
  ['x'.repeat(101), null],
  ['   ', null],
  ['\0 Contoh\0 Dua \0', 'Contoh Dua'],
  ['\0', null],
])('the name %j becomes %j', (typed, name) => {
  expect(cleanName(typed)).toBe(name)
})
