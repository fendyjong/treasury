import { expect, test } from 'vitest'
import { presetActions } from './grant-presets'

const names = [
  'books.account.delete',
  'books.account.post',
  'books.account.view',
  'books.entry.create',
  'tax.view.edit',
]

test.each([
  ['view', ['books.account.view']],
  ['bookkeeping', ['books.account.post', 'books.account.view', 'books.entry.create', 'tax.view.edit']],
  ['everything', names],
] as const)('%s ticks by the last word of the name', (preset, ticked) => {
  expect(presetActions(preset, names)).toEqual(ticked)
})
