import { can, requireUser } from '@/modules/access/check'
import { cleanText } from '@/modules/access/username'
import { postableAccounts } from '@/modules/books/entries'
import { booksOf } from '@/modules/books/ledger'
import { parseAmount } from '@/modules/books/money'
import { isDay } from '@/modules/books/today'
import { viewableAccounts } from '@/modules/books/visible'
import { nameToAddTo, type Side } from '@/modules/documents/documents'
import { kinds } from '@/modules/documents/kinds'
import 'server-only'
import { conversationOf } from './conversations'

// What the assistant may only propose. Nothing here writes: a proposal is kept in the answer that made it, and becomes a
// record only when its user saves the ordinary form.

type ProposedLine = { account: string; debit: string; credit: string; memo: string }
export type EntryProposal = {
  form: 'entry'
  taxpayer: string
  date: string
  description: string
  lines: ProposedLine[]
  /** Whether the check left out something that the model gave. */
  empty: boolean
}
type DocumentFields = Record<'name' | 'number' | 'issuedOn' | 'expiresOn' | 'notes', string>
export type DocumentProposal = { form: 'document'; kind: string; old: boolean; empty: boolean } & DocumentFields & Side
export type Proposal = EntryProposal | DocumentProposal

/** A line as the model writes it. */
export type AskedLine = Partial<Record<'account_code' | 'debit' | 'credit' | 'memo', string>>
export type AskedEntry = { taxpayer: string; date?: string; description?: string; lines: AskedLine[] }
export type AskedDocument = {
  taxpayer?: string
  household?: boolean
  kind: string
  old?: boolean
} & Partial<Record<'name' | 'number' | 'issued_on' | 'expires_on' | 'notes', string>>

/** Counts the fields of which something was given and left out. */
function checker() {
  let left = 0
  return {
    /** What `read` makes of a text; empty when there is none, or when `read` refuses it. */
    keep(text: string | undefined, read: (text: string) => string | null | undefined) {
      const trimmed = text?.trim()
      if (!trimmed) return ''
      const kept = read(trimmed)
      if (!kept) left += 1
      return kept || ''
    },
    /** A text as saving reads it, and no longer than its form takes. */
    cut(text: string | undefined, length: number) {
      const characters = [...cleanText(text ?? '').replaceAll('\r\n', '\n')]
      if (characters.length > length) left += 1
      return characters.slice(0, length).join('')
    },
    left: () => left,
  }
}
/** A zero stands for no amount, as on the other side of a line that is read. */
const given = (amount?: string) => (/^0+([.,]0{1,2})?$/.test(amount?.trim() ?? '') ? '' : amount)
const day = (text: string) => (isDay(text) ? text : null)

/** The model is told nothing of the books, only how many fields were left empty. */
const shown = <P extends Proposal>(proposal: Omit<P, 'empty'>, left: number) => ({
  sent: { shown: true, left_empty: left },
  proposal: { ...proposal, empty: left > 0 } as P,
})

/** The accounts of the form for a new entry. */
export const accountsToPropose = async (taxpayer: string) =>
  (await postableAccounts(taxpayer)).filter(({ archived_at }) => !archived_at)

/** An entry for the form of a new one. Null where the signed-in user may add none, and false for a wrong input. */
export async function proposeEntry({ taxpayer, date, description, lines }: AskedEntry) {
  const books = await booksOf(taxpayer)
  if (!books?.currency || !(await can('books.entry.create', { taxpayer }))) return null
  if (lines.length === 0 || lines.length > 100) return false

  const ids = new Map((await accountsToPropose(taxpayer)).map(({ code, id }) => [code, id]))
  const foreign = new Set((await viewableAccounts(taxpayer)).flatMap(({ code, currency }) => (currency ? [code] : [])))
  // Its amounts would be taken for amounts in the currency of the books.
  const isForeign = lines.some(({ account_code }) => foreign.has(account_code?.trim() ?? ''))
  const readAmount = isForeign ? () => null : parseAmount
  const { keep, cut, left } = checker()
  const proposal = {
    form: 'entry' as const,
    taxpayer,
    date: keep(date, day),
    description: cut(description, 500),
    lines: lines.map(({ account_code, debit, credit, memo }) => ({
      account: keep(account_code, (code) => ids.get(code)),
      debit: keep(given(debit), readAmount),
      credit: keep(given(credit), readAmount),
      memo: cut(memo, 200),
    })),
  }
  return shown<EntryProposal>(proposal, left())
}

/** A document for the form of a new one, of a taxpayer or of the user's own household. Answers like `proposeEntry`. */
export async function proposeDocument({ taxpayer, household, ...asked }: AskedDocument) {
  if ((taxpayer !== undefined) === (household === true)) return false
  if (!(kinds as readonly string[]).includes(asked.kind)) return false
  const side: Side = taxpayer !== undefined ? { taxpayer } : { household: (await requireUser()).householdId }
  if ((await nameToAddTo(side)) === null) return null

  const { keep, cut, left } = checker()
  const proposal = {
    form: 'document' as const,
    ...side,
    kind: asked.kind,
    name: cut(asked.name, 100),
    number: cut(asked.number, 100),
    issuedOn: keep(asked.issued_on, day),
    expiresOn: keep(asked.expires_on, day),
    notes: cut(asked.notes, 1000),
    old: asked.old ?? false,
  }
  return shown<DocumentProposal>(proposal, left())
}

/**
 * The proposal that an address names as `<conversation>.<position>.<index>`, or null. It comes from a conversation of the
 * signed-in user, so an address made by somebody else fills nothing in. `file` is the name of the file that went with the
 * question.
 */
export async function proposalOf(word: unknown): Promise<(Proposal & { file?: string }) | null> {
  const [, conversation, position, index] =
    (typeof word === 'string' && /^([^.]+)\.(\d{1,6})\.(\d{1,6})$/.exec(word)) || []
  if (!conversation) return null
  const found = await conversationOf(conversation)
  if (!found || 'unreadable' in found) return null
  const message = found.messages[Number(position)]
  const proposal = message?.role === 'assistant' && message.proposals?.[Number(index)]
  if (!proposal) return null
  const question = found.messages[Number(position) - 1]
  return question?.role === 'user' && question.file ? { ...proposal, file: question.file } : proposal
}
