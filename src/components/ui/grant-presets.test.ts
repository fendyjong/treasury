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

const papers = ['view', 'create', 'edit', 'delete'].map((verb) => `documents.personal.${verb}`)

test('papers of identity are ticked along with other things by "everything" alone', () => {
  const all = [...names, ...papers]
  expect(presetActions('view', all)).toEqual(['books.account.view'])
  expect(presetActions('bookkeeping', all)).toEqual(presetActions('bookkeeping', names))
  expect(presetActions('everything', all)).toEqual(all)
})

test('for one personal document alone the presets tick as for anything else', () => {
  const one = papers.filter((name) => !name.endsWith('.create'))
  expect(presetActions('view', one)).toEqual(['documents.personal.view'])
  expect(presetActions('bookkeeping', one)).toEqual(['documents.personal.view', 'documents.personal.edit'])
  expect(presetActions('everything', one)).toEqual(one)
})
