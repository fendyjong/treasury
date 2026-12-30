import { expect, test } from 'vitest'
import { kindOf } from './kind-of'

const bytes = (text: string) => Buffer.from(text, 'latin1')

test.each([
  ['application/pdf', '%PDF-1.7\n'],
  ['image/jpeg', '\xff\xd8\xff\xe0\x00\x10JFIF'],
  ['image/png', '\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR'],
  ['image/webp', 'RIFF\x24\x00\x00\x00WEBPVP8 '],
])('knows %s', (type, start) => {
  expect(kindOf(bytes(start))).toBe(type)
})

test.each([
  ['a text', 'Halo, ini teks biasa.'],
  ['an SVG', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
  ['an HTML page', '<!doctype html><script>1</script>'],
  ['a PDF that starts later', '<html>%PDF-1.7'],
  ['a sound in the same container as WebP', 'RIFF\x24\x00\x00\x00WAVEfmt '],
  ['a file cut off inside the mark', 'RIFF\x24\x00WEBP'.slice(0, 8)],
  ['a file that ends with the mark before its place', 'RIFFWEBP'],
  ['nothing', ''],
])('refuses %s', (_, start) => {
  expect(kindOf(bytes(start))).toBeNull()
})
