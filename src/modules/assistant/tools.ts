import { can } from '@/modules/access/check'
import { assetList, listYear } from '@/modules/assets/asset-list'
import { ownerOf, type NamedAsset } from '@/modules/assets/assets'
import { accountOf, ledgerOf } from '@/modules/books/accounts'
import { entryOf, journalOf } from '@/modules/books/entries'
import { booksOf, booksToEnter } from '@/modules/books/ledger'
import {
  balanceSheet,
  cashFlow,
  hiddenFrom,
  isReport,
  profitLoss,
  reportDates,
  reports,
  type Report,
  type ReportDates,
  type Section,
} from '@/modules/books/reports'
import { isDay, today } from '@/modules/books/today'
import { hiddenCount, isId, viewableAccounts } from '@/modules/books/visible'
import { documentParts, type Part } from '@/modules/documents/documents'
import { kinds } from '@/modules/documents/kinds'
import 'server-only'
import { proposeDocument, proposeEntry, type AskedLine, type Proposal } from './proposals'

// What the assistant can read and propose. Each tool asks what its page asks and goes through the functions of that page,
// as the signed-in user. Whatever is `sent` leaves the server, so each names its fields one by one and never passes a row
// on.

type Values = {
  taxpayer: string
  account: string
  entry: string
  report: Report
  year: string
  from: string
  to: string
  asOf: string
  page: number
  date: string
  description: string
  lines: AskedLine[]
  household: boolean
  kind: string
  name: string
  number: string
  issued_on: string
  expires_on: string
  notes: string
  old: boolean
}
type Name = keyof Values

const idOf = (description: string) => ({
  schema: { type: 'string', description },
  fits: (value: unknown) => typeof value === 'string' && isId(value),
})
const dayOf = (description: string) => ({
  schema: { type: 'string', description: `${description}, as YYYY-MM-DD.` },
  fits: isDay,
})

/** A text that the tool itself checks, because a wrong one only leaves its field empty. */
const textOf = (description: string) => ({
  schema: { type: 'string', description },
  fits: (value: unknown) => typeof value === 'string',
})
const yesOrNo = (description: string) => ({
  schema: { type: 'boolean', description },
  fits: (value: unknown) => typeof value === 'boolean',
})
const amount = 'digits with at most two decimals after a dot, such as 1500000.50; leave it out when there is none.'
const lineFields: Record<keyof AskedLine, object> = {
  account_code: { type: 'string', description: 'The code of an account from list_accounts, not its id.' },
  debit: { type: 'string', description: `The debit, as ${amount}` },
  credit: { type: 'string', description: `The credit, as ${amount}` },
  memo: { type: 'string', description: 'A note on this line, at most 200 characters.' },
}
const isLine = (value: unknown) =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.entries(value).every(([name, text]) => Object.hasOwn(lineFields, name) && typeof text === 'string')

/** Each input: what the model is told about it, and whether a value that it sent can be one. */
const inputs: Record<Name, { schema: object; fits: (value: unknown) => boolean }> = {
  taxpayer: idOf('The id of a taxpayer from list_taxpayers.'),
  account: idOf('The id of an account from list_accounts.'),
  entry: idOf('The id of an entry from journal or ledger.'),
  report: { schema: { type: 'string', enum: reports }, fits: isReport },
  year: {
    schema: { type: 'string', pattern: '^[0-9]{4}$', description: 'A year, as four digits.' },
    fits: (value) => typeof value === 'string' && /^\d{4}$/.test(value),
  },
  from: dayOf('The first day'),
  to: dayOf('The last day'),
  asOf: dayOf('The day of a balance sheet'),
  page: {
    schema: { type: 'integer', minimum: 1, maximum: 999999, description: 'The page, 1 when it is left out.' },
    fits: (value) => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 999999,
  },
  date: textOf('The day of the entry, as YYYY-MM-DD.'),
  description: textOf('What the entry is about, at most 500 characters.'),
  lines: {
    schema: {
      type: 'array',
      minItems: 1,
      maxItems: 100,
      items: { type: 'object', properties: lineFields, additionalProperties: false },
      description: 'The lines of the entry, whose debits and credits add up to the same.',
    },
    fits: (value) => Array.isArray(value) && value.every(isLine),
  },
  household: yesOrNo('True for a document of the household itself, instead of a taxpayer.'),
  kind: {
    schema: { type: 'string', enum: kinds, description: 'What the document is.' },
    fits: (value) => typeof value === 'string',
  },
  name: textOf('A name that tells the document from others of its kind, at most 100 characters.'),
  number: textOf('The number on the document, at most 100 characters.'),
  issued_on: textOf('The day of issue, as YYYY-MM-DD.'),
  expires_on: textOf('The last day it is valid, as YYYY-MM-DD.'),
  notes: textOf('Notes, at most 1000 characters.'),
  old: yesOrNo('True for an old document that nobody needs a reminder of.'),
}

type Input = Partial<Values>
/** What is sent, and the dates that were used where the input may leave them out. */
type Found = { sent: object; used?: Input; proposal?: Proposal }
type Tool = {
  description: string
  needs: Name[]
  may: Name[]
  /** Set on a tool that reads nothing and gives a filled form for the user to check. */
  proposes?: true
  /** Null when there is nothing that the user may see, and false for an input that only the tool can tell is wrong. */
  run: (input: Input) => Promise<Found | null | false>
}

/** Ties the input of `run` to the names in `needs` and `may`, which `inputOf` checks. */
const tool = <Needs extends Name = never, May extends Name = never>(made: {
  description: string
  needs?: Needs[]
  may?: May[]
  proposes?: true
  run: (input: Pick<Values, Needs> & Partial<Pick<Values, May>>) => Promise<Found | null | false>
}): Tool => ({ needs: [], may: [], ...made, run: made.run as Tool['run'] })

/** The books of a taxpayer that the signed-in user may enter and that are open, or null. */
async function openBooksOf(taxpayer: string) {
  const books = await booksOf(taxpayer)
  return books?.currency ? books : null
}

const sectionOf = ({ of, rows, total }: Section<string>) => ({
  name: of,
  rows: rows.map(({ account: { code, name }, amount }) => ({ code, name, amount })),
  total,
})

/** The figures of a report, or null for a user who may not see it. */
async function figuresOf(report: Report, taxpayer: string, dates: ReportDates) {
  const { asOf, from, to } = dates
  if (report === 'balance-sheet') {
    const found = await balanceSheet(taxpayer, asOf)
    if (!found) return null
    const { asset, liability, equity, resultSoFar } = found
    return { asOf, sections: [asset, liability, equity].map(sectionOf), resultSoFar }
  }
  if (report === 'profit-loss') {
    const found = await profitLoss(taxpayer, dates)
    return found && { from, to, sections: [found.income, found.expense].map(sectionOf), result: found.result }
  }
  const found = await cashFlow(taxpayer, dates)
  if (!found) return null
  const { start, groups, netChange, end } = found
  return { from, to, start, sections: groups.map(sectionOf), netChange, end }
}

const nameOf = ({ record }: Pick<NamedAsset, 'id' | 'record'>) => record?.name ?? null

const documentsIn = ({ name, side, documents }: Part) => ({
  name,
  of: 'taxpayer' in side ? 'taxpayer' : 'household',
  // Never the number and never the notes.
  documents: documents.map(({ kind, name, issuedOn, expiresOn, old, reminder }) => ({
    kind,
    name,
    issuedOn,
    expiresOn,
    old,
    reminder,
  })),
})

const tools = {
  list_taxpayers: tool({
    description:
      'Lists the taxpayers whose books the user may open, each with its id, name, household and currency, which is null while the books are not open; it takes no input.',
    run: async () => {
      const books = await booksToEnter()
      return {
        sent: { taxpayers: books.map(({ id, name, household, currency }) => ({ id, name, household, currency })) },
      }
    },
  }),
  list_accounts: tool({
    description:
      'Lists the accounts of one taxpayer, each with its id, code, name, type and currency, which is null for the currency of the books; the input is the taxpayer.',
    needs: ['taxpayer'],
    run: async ({ taxpayer }) => {
      if (!(await openBooksOf(taxpayer))) return null
      const accounts = await viewableAccounts(taxpayer)
      if (accounts.length === 0 && !(await can('books.account.create', { taxpayer }))) return null
      return {
        sent: {
          accounts: accounts.map(({ id, code, name, type, is_cash, archived_at, currency }) => ({
            id,
            code,
            name,
            type,
            isCash: is_cash,
            archived: archived_at !== null,
            currency,
          })),
        },
      }
    },
  }),
  journal: tool({
    description:
      'Lists the journal entries of one taxpayer, newest first and 50 on a page, with how many are hidden from the user; the input is the taxpayer and, when wanted, the first and last day and the page.',
    needs: ['taxpayer'],
    may: ['from', 'to', 'page'],
    run: async ({ taxpayer, from, to, page = 1 }) => {
      if (!(await openBooksOf(taxpayer)) || !(await can('books.entry.view', { taxpayer }))) return null
      const { entries, more } = await journalOf(taxpayer, { from, to }, page)
      return {
        sent: {
          entries: entries.map(({ id, number, date, description, cancelled, total }) => ({
            id,
            number,
            date,
            description,
            cancelled,
            total,
          })),
          more,
          hidden: await hiddenCount({ taxpayer, from, to }),
        },
      }
    },
  }),
  entry: tool({
    description:
      'Gives one journal entry as it stands now, with the account, debit, credit, foreign and memo of each line; debit and credit are in the currency of the books, and foreign is the amount in the currency of the account, below zero for what goes out, or null; the input is the taxpayer and the entry.',
    needs: ['taxpayer', 'entry'],
    run: async ({ taxpayer, entry }) => {
      if (!(await openBooksOf(taxpayer))) return null
      const found = await entryOf(taxpayer, entry)
      if (!found) return null
      const { date, description, cancelled, lines } = found.current
      return {
        sent: {
          number: found.number,
          date,
          description,
          cancelled,
          lines: lines.map(({ code, name, debit, credit, foreign, memo }) => ({
            code,
            name,
            debit,
            credit,
            // As in the ledger: below zero for what goes out.
            foreign: foreign && (debit === '0.00' ? `-${foreign.amount}` : foreign.amount),
            memo,
          })),
        },
      }
    },
  }),
  ledger: tool({
    description:
      'Lists the lines on one account, oldest first and 100 on a page, with the balance after each and how many entries are hidden from the user; debit, credit and balance are in the currency of the books, and foreign is the amount in the currency of the account, below zero for what goes out, or null; the input is the taxpayer, the account and, when wanted, the first and last day and the page.',
    needs: ['taxpayer', 'account'],
    may: ['from', 'to', 'page'],
    run: async ({ taxpayer, account: id, from, to, page = 1 }) => {
      if (!(await openBooksOf(taxpayer))) return null
      const account = await accountOf(taxpayer, id)
      if (!account) return null
      const { lines, more } = await ledgerOf(account, { from, to }, page)
      const maySeeEntries = await can('books.entry.view', { taxpayer })
      return {
        sent: {
          lines: lines.map(({ entry, number, date, description, memo, debit, credit, foreign, balance, visible }) => ({
            // A cash account also shows the lines of entries that the user may not open.
            ...(visible && maySeeEntries && { entry }),
            number,
            date,
            description,
            memo,
            debit,
            credit,
            foreign,
            balance,
          })),
          more,
          // The balance rests on everything before, so what is hidden is counted from the beginning.
          hidden: account.is_cash ? 0 : await hiddenCount({ taxpayer, account: id, to }),
        },
      }
    },
  }),
  report: tool({
    description:
      'Gives a balance sheet, whose total of equity includes resultSoFar, a profit and loss statement or a cash-flow report of one taxpayer, with how many entries are hidden from the user; the input is the taxpayer, the report and, when wanted, the day of a balance sheet, today without it, or both the first and the last day of the others, this year without them.',
    needs: ['taxpayer', 'report'],
    may: ['asOf', 'from', 'to'],
    run: async ({ taxpayer, report, ...asked }) => {
      const { asOf, from, to } = asked
      // Half a period, or a day that this report does not use: the model would believe that it got what it asked for.
      if (report === 'balance-sheet' ? from || to : asOf || !from !== !to) return false
      const books = await openBooksOf(taxpayer)
      if (!books) return null
      const dates = reportDates(asked, books.zone)
      const figures = await figuresOf(report, taxpayer, dates)
      return figures && { sent: { ...figures, hidden: await hiddenFrom(report, taxpayer, dates) }, used: dates }
    },
  }),
  asset_list: tool({
    description:
      'Lists what one taxpayer owned at the end of a year, with the cost and the amount of each asset when the user may see figures, and the names of its other assets; the input is the taxpayer and the year, from 1900 to this one.',
    needs: ['taxpayer', 'year'],
    run: async ({ taxpayer, year: asked }) => {
      if (!(await openBooksOf(taxpayer))) return null
      const owner = await ownerOf(taxpayer)
      if (!owner) return null
      const year = listYear(asked, today(owner.zone))
      // The page takes another year in place of one that it does not know.
      if (year !== asked) return false
      const { amounts, others: rest } = await assetList(taxpayer, year)
      const others = rest.map(nameOf)
      if (!amounts) return { sent: { year, amounts, others } }
      return {
        sent: {
          year,
          rows: amounts.rows.map(({ id, record, cost, amount, sold }) => ({
            name: nameOf({ id, record }),
            group: record?.group ?? null,
            bought: record?.year ?? null,
            cost,
            amount,
            sold: sold ?? null,
          })),
          unnamed: amounts.unnamed.map(({ code, name, amount }) => ({ code, name, amount })),
          total: { cost: amounts.total.cost, amount: amounts.total.amount },
          hidden: amounts.hidden,
          others,
        },
      }
    },
  }),
  list_documents: tool({
    description:
      'Lists the papers of people and households that the user may see, such as passports, each with its kind, name, days of issue and expiry, whether it is an old one, and whether it runs out soon or ran out; it takes no input.',
    run: async () => {
      const { ofHousehold, ofTaxpayers, ofOthers } = await documentParts()
      return { sent: { parts: [ofHousehold, ...ofTaxpayers, ...ofOthers].map(documentsIn) } }
    },
  }),
  propose_entry: tool({
    description:
      'Shows the user the form of a new journal entry, filled in for them to check and save, and saves nothing itself; the input is the taxpayer, the lines and, when known, the date and the description; when a line is on an account in another currency, leave debit and credit out of every line and put the foreign amount into the memo.',
    needs: ['taxpayer', 'lines'],
    may: ['date', 'description'],
    proposes: true,
    run: proposeEntry,
  }),
  propose_document: tool({
    description:
      'Shows the user the form of a new document, filled in for them to check and save, and saves nothing itself; the input is the kind, either the taxpayer or household as true, and what is known of the document.',
    needs: ['kind'],
    may: ['taxpayer', 'household', 'name', 'number', 'issued_on', 'expires_on', 'notes', 'old'],
    proposes: true,
    run: proposeDocument,
  }),
}

export type ToolName = keyof typeof tools
const isTool = (name: unknown): name is ToolName => typeof name === 'string' && Object.hasOwn(tools, name)

/** Whether a call that the model made is of a tool that proposes. */
export const isProposing = (name: unknown) => isTool(name) && tools[name].proposes === true

/** The tools as a request to the model names them. */
export const toolList = Object.entries<Tool>(tools).map(([name, { description, needs, may }]) => ({
  type: 'function' as const,
  function: {
    name,
    description,
    parameters: {
      type: 'object',
      properties: Object.fromEntries([...needs, ...may].map((input) => [input, inputs[input].schema])),
      required: needs,
      additionalProperties: false,
    },
  },
}))

/** The input that the model wrote, or null when it is not one of this tool. */
function inputOf({ needs, may }: Tool, written: unknown): Input | null {
  if (typeof written !== 'string') return null
  let input: unknown
  try {
    // Some models write nothing at all for a tool without input.
    input = JSON.parse(written || '{}')
  } catch {
    return null
  }
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null
  const names: string[] = [...needs, ...may]
  if (!needs.every((name) => name in input)) return null
  if (!Object.entries(input).every(([name, value]) => names.includes(name) && inputs[name as Name].fits(value)))
    return null
  const { from, to } = input as Input
  return from && to && from > to ? null : input
}

/** What was read for an answer: a tool with its input and the dates that were used. */
export type Read = { tool: Exclude<ToolName, 'propose_entry' | 'propose_document'>; input: Input }

/**
 * Runs the tool that the model asked for, as the signed-in user. `sent` is what the model gets. `read` is there only when
 * something was read: not for a wrong input, not where there is nothing that the user may see, and not for a tool that
 * proposes, which gives a `proposal`.
 */
export async function callTool(
  name: unknown,
  written: unknown
): Promise<{ sent: object; read?: Read; proposal?: Proposal }> {
  const wrong = { sent: { error: 'wrong input' } }
  const input = isTool(name) ? inputOf(tools[name], written) : null
  if (!isTool(name) || !input) return wrong
  const found = await tools[name].run(input)
  if (found === false) return wrong
  // The same for what is not allowed and for what is not there.
  if (!found) return { sent: { error: 'nothing to see' } }
  if (tools[name].proposes) return { sent: found.sent, proposal: found.proposal }
  return { sent: found.sent, read: { tool: name as Read['tool'], input: { ...input, ...found.used } } }
}
