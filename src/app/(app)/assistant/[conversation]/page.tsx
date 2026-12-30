import { Strong, Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { askAction, deleteConversation } from '@/modules/assistant/actions'
import { ChatForm } from '@/modules/assistant/components/chat-form'
import { DeleteConversationForm } from '@/modules/assistant/components/delete-conversation-form'
import { conversationOf, type Message } from '@/modules/assistant/conversations'
import type { Proposal } from '@/modules/assistant/proposals'
import { lacking } from '@/modules/assistant/settings'
import type { Read } from '@/modules/assistant/tools'
import { booksOf } from '@/modules/books/ledger'
import { reportTitle } from '@/modules/books/reports'
import type { Period } from '@/modules/books/today'
import { viewableAccounts } from '@/modules/books/visible'
import type { kinds } from '@/modules/documents/kinds'
import { getTranslations } from 'next-intl/server'

/** What was read, in words, with the names that the signed-in user may see now. */
async function textOf({ tool, input }: Read) {
  const t = await getTranslations('assistant.read')
  const tBooks = await getTranslations('books.report')
  const { taxpayer: id, account: accountId, report, year = '', asOf } = input
  if (id === undefined) return t(tool as 'list_taxpayers' | 'list_documents')

  const taxpayer = (await booksOf(id))?.name
  const found = accountId && (await viewableAccounts(id)).find((one) => one.id === accountId)
  if (taxpayer === undefined || (accountId && !found)) return t('noLonger')

  const periodOf = ({ from, to }: Period) => {
    if (from && to) return `${from} – ${to}`
    if (from) return t('from', { from })
    return to ? t('until', { to }) : t('allTime')
  }
  return t(tool, {
    taxpayer,
    year,
    account: found ? `${found.code} ${found.name}` : '',
    report: report ? tBooks(reportTitle[report]) : '',
    period: report === 'balance-sheet' && asOf ? asOf : periodOf(input),
  })
}

type SaidProps = {
  message: Message
  conversation: string
  /** The message's place in the conversation. */
  position: number
  /** The signed-in user's. */
  household: string
}

/** The form that a proposal fills in. */
const addressOf = (proposal: Proposal, household: string, word: string) => {
  if (proposal.form === 'entry') return `/books/${proposal.taxpayer}/entries/new?proposal=${word}`
  const side = 'taxpayer' in proposal ? `taxpayer=${proposal.taxpayer}` : `household=${household}`
  return `/documents/new?${side}&proposal=${word}`
}

/** A question or an answer. What the model wrote is shown as the characters it is. */
async function Said({ message, conversation, position, household }: SaidProps) {
  const t = await getTranslations('assistant')
  const tKind = await getTranslations('documents.kind')
  const proposals = message.role === 'assistant' ? (message.proposals ?? []) : []
  const read = message.role === 'assistant' ? await Promise.all(message.read.map(textOf)) : []
  const titleOf = (proposal: Proposal) => {
    if (proposal.form === 'document')
      return t('proposal.document', { name: proposal.name || tKind(proposal.kind as (typeof kinds)[number]) })
    const description = proposal.description || t('proposal.noDescription')
    const { date } = proposal
    return date ? t('proposal.entry', { date, description }) : t('proposal.entryNoDate', { description })
  }

  return (
    <div className="space-y-2">
      <h2>
        <Strong>{message.role === 'user' ? t('chat.you') : t('title')}</Strong>
      </h2>
      <Text className="break-words whitespace-pre-wrap">{message.content}</Text>
      {read.length > 0 && (
        <Text>
          {t('read.title')} {read.join('; ')}
        </Text>
      )}
      {proposals.map((proposal, index) => (
        <Text key={index} className="break-words">
          <span className="block">{titleOf(proposal)}</span>
          {proposal.empty && <span className="block">{t('proposal.incomplete')}</span>}
          <TextLink href={addressOf(proposal, household, `${conversation}.${position}.${index}`)}>
            {t('proposal.open')}
          </TextLink>
        </Text>
      ))}
    </div>
  )
}

export default async function ConversationPage({ params }: { params: Promise<{ conversation: string }> }) {
  const user = await requireUser()
  const { conversation: id } = await params
  const found = await conversationOf(id)
  if (!found) return <Denied />

  const t = await getTranslations('assistant')
  const missing = 'unreadable' in found ? 'ask.unreadable' : await lacking(user.householdId)
  const messages = 'unreadable' in found ? [] : found.messages
  const said = messages.map((message, position) => (
    <Said key={position} message={message} conversation={id} position={position} household={user.householdId} />
  ))

  return (
    <>
      <PageHeader title={'unreadable' in found ? t('conversations.unreadable') : found.title} />
      <div className="mt-8 max-w-3xl space-y-8">
        <DeleteConversationForm action={deleteConversation} conversation={id} />
        {said.slice(0, -2)}
        {/* The last question is the heading that gets the focus when an answer makes the form anew. */}
        <section className="space-y-8">
          {said.slice(-2)}
          {missing ? (
            <Text>{t(missing)}</Text>
          ) : (
            <ChatForm key={messages.length} action={askAction} conversation={id} />
          )}
        </section>
      </div>
    </>
  )
}
