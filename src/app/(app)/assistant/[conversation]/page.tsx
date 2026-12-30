import { Strong, Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { askAction, deleteConversation } from '@/modules/assistant/actions'
import { ChatForm } from '@/modules/assistant/components/chat-form'
import { DeleteConversationForm } from '@/modules/assistant/components/delete-conversation-form'
import { conversationOf, type Message } from '@/modules/assistant/conversations'
import { lacking } from '@/modules/assistant/settings'
import type { Read } from '@/modules/assistant/tools'
import { booksOf } from '@/modules/books/ledger'
import { reportTitle } from '@/modules/books/reports'
import type { Period } from '@/modules/books/today'
import { viewableAccounts } from '@/modules/books/visible'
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

/** A question or an answer. What the model wrote is shown as the characters it is. */
async function Said({ message }: { message: Message }) {
  const t = await getTranslations('assistant')
  const read = message.role === 'assistant' ? await Promise.all(message.read.map(textOf)) : []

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
  const said = messages.map((message, position) => <Said key={position} message={message} />)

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
