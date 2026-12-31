import { numberFormat } from '@/modules/assets/assets'
import { today } from '@/modules/books/today'
import { getLocale, getTranslations } from 'next-intl/server'
import 'server-only'
import writeExcelFile, { type CellObject } from 'write-excel-file/node'
import type { AssetRow, Figures, Month } from './figures'
import { linesOf } from './lines'

type Cell = CellObject | null
type Books = { name: string; country: string; currency: string; zone: string }

/** Always a text, so a name that starts with `=` is never run as a formula. */
const text = (value: string | null | undefined): Cell => (value ? { value, type: String } : null)
const head = (value: string): Cell => ({ value, type: String, fontWeight: 'bold' })

/** A number that can be added up when a spreadsheet program keeps every digit of it, else a text. */
function amount(value: string): Cell {
  const isExact = Number(value).toFixed(2) === value && value.replace(/\D/g, '').length <= 15
  return isExact ? { value: Number(value), type: Number, format: '#,##0.00' } : text(value)
}

const grouped = new Intl.NumberFormat('en', { minimumFractionDigits: 2 })

/** How many characters wide a cell is shown. A Chinese character takes the place of two. */
function widthOf(cell: Cell) {
  if (cell?.value === undefined) return 0
  const shown = typeof cell.value === 'number' && cell.format ? grouped.format(cell.value) : String(cell.value)
  return Math.max(...shown.split('\n').map((line) => line.length + (line.match(/[\u2e80-\uffef]/g)?.length ?? 0)))
}

/** The widest a column can be in a spreadsheet file. */
const WIDEST = 255

const columnsOf = (table: Cell[][]) =>
  table[0].map((_, index) => ({ width: Math.min(WIDEST, Math.max(...table.map((row) => widthOf(row[index]))) + 2) }))

/** The spreadsheet of a year: its name and its bytes. */
export async function workbook(file: Figures['file'], { name, country, currency, zone }: Books, year: string) {
  const locale = await getLocale()
  const t = await getTranslations('tax')
  const tBooks = await getTranslations('books')
  const tAssets = await getTranslations('assets')
  const formOf = (line: string) => text(linesOf(country)?.find(({ key }) => key === line)?.form)

  const top = [
    name,
    year,
    currency,
    t('madeOn', { date: today(zone) }),
    t('notTax'),
    ...(file.hidden ? [tBooks('hidden', { count: file.hidden })] : []),
    ...(file.unassigned.count ? [t('unassigned', { count: file.unassigned.count })] : []),
  ].map((line) => [text(line)])
  /** A sheet from its table, whose first row is the head. */
  const sheet = (name: string, table: Cell[][]) => ({
    sheet: t(`sheet.${name}`),
    data: [...top, [], ...table],
    columns: columnsOf(table),
  })

  const monthName = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' })
  const figures: (keyof Omit<Month, 'month'>)[] = [
    'turnover',
    'turnoverSoFar',
    'wages',
    'withheld',
    'paidOver',
    'income',
    'expenses',
    'result',
  ]
  const months = [
    ['month', ...figures].map((column) => head(t(`column.${column}`))),
    [null, ...figures.map((line) => (['turnover', 'wages', 'withheld'].includes(line) ? formOf(line) : null))],
    ...file.months.map(({ month, ...row }) => [
      text(month ? monthName.format(new Date(Date.UTC(Number(year), month - 1))) : t('total')),
      ...figures.map((key) => (row[key] === null ? null : amount(row[key]))),
    ]),
  ]

  const costRow = (line: string, form: string | null, row: Figures['file']['unassigned']['rows'][number]) => [
    text(line),
    text(form),
    text(tBooks(`type.${row.type}`)),
    text(row.code),
    text(row.name),
    amount(row.amount),
  ]
  const costs = [
    ['line', 'form', 'type', 'code', 'name', 'amount'].map((column) => head(t(`column.${column}`))),
    ...file.costs.flatMap(({ line, form, rows, total }) => [
      ...rows.map((row) => costRow(t(`line.${line}`), form, row)),
      [text(t(`line.${line}`)), null, null, null, text(t('total')), amount(total)],
    ]),
    ...file.unassigned.rows.map((row) => costRow(t('unassignedTitle'), null, row)),
  ]

  const inLocale = numberFormat(locale)
  const countries = new Intl.DisplayNames(locale, { type: 'region' })
  const nameOf = (row: AssetRow) => {
    if (row.of === 'asset') return row.record?.name ?? tAssets('unreadable', { id: row.id })
    const account = `${row.account.code} ${row.account.name}`
    return row.of === 'cash' ? account : tAssets('unnamed', { account })
  }
  const assetRow = (row: AssetRow) => {
    const record = row.of === 'asset' ? row.record : null
    const assessed = record?.assessed[year]
    const notes = text(record?.notes)
    const purchase = row.of === 'asset' ? undefined : row.purchase
    return [
      text(nameOf(row)),
      text(record?.group),
      text(record?.year ?? purchase?.day.slice(0, 4)),
      amount(row.cost),
      assessed ? amount(assessed) : null,
      amount(row.amount),
      row.of === 'asset' && row.sold ? { value: Number(row.sold), type: Number } : null,
      text(record?.documentType),
      text(record?.documentNumber),
      purchase ? amount(purchase.amount) : text(record?.quantity && inLocale(record.quantity)),
      text(record?.unit ?? purchase?.currency),
      text(purchase?.day),
      text(purchase && inLocale(purchase.rate)),
      text(record?.country && countries.of(record.country)),
      notes && { ...notes, wrap: true },
    ]
  }
  const assets = [
    [
      ...['field.name', 'field.group', 'field.year', 'cost', 'assessed', 'amount'].map((key) => tAssets(key)),
      t('column.sold'),
      ...['documentType', 'documentNumber', 'quantity', 'unit'].map((key) => tAssets(`field.${key}`)),
      t('column.boughtOn'),
      t('column.rate'),
      ...['country', 'notes'].map((key) => tAssets(`field.${key}`)),
    ].map(head),
    ...file.assets.rows.map(assetRow),
    [text(t('total')), null, null, null, null, amount(file.assets.total)],
  ]
  const assetSheet = sheet('assets', assets)

  const debts = [
    ['code', 'name', 'amount'].map((column) => head(t(`column.${column}`))),
    ...file.debts.rows.map((row) => [text(row.account.code), text(row.account.name), amount(row.amount)]),
    [null, text(t('total')), amount(file.debts.total)],
  ]

  const bytes = await writeExcelFile([
    sheet('months', months),
    sheet('income', costs),
    { ...assetSheet, data: [...assetSheet.data, [], [text(tAssets('asToday'))]] },
    sheet('debts', debts),
  ]).toBuffer()
  // What no file name may hold on one system or another.
  return { name: `${year} ${name}.xlsx`.replace(/[/\\:*?"<>|\p{Cc}]/gu, ''), bytes }
}
