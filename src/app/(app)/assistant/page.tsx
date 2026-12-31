import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { askAction, deleteConversation, removeKey, saveKey, saveModel } from '@/modules/assistant/actions'
import { ChatForm } from '@/modules/assistant/components/chat-form'
import { DeleteConversationForm } from '@/modules/assistant/components/delete-conversation-form'
import { KeyForm } from '@/modules/assistant/components/key-form'
import { ModelForm } from '@/modules/assistant/components/model-form'
import { RemoveKeyForm } from '@/modules/assistant/components/remove-key-form'
import { conversationsOf } from '@/modules/assistant/conversations'
import type { Model } from '@/modules/assistant/models'
import { householdModels, settingsOf, spentIn } from '@/modules/assistant/settings'
import { ownZone } from '@/modules/books/reports'
import { fileInfo } from '@/modules/files/files'
import { getLocale, getTranslations } from 'next-intl/server'
import { Suspense } from 'react'

/** The picker, or what is known without the list. */
async function ModelPart({ list, stored }: { list: Promise<Model[] | null>; stored: string | null }) {
  const t = await getTranslations('assistant')
  const models = await list
  if (!models)
    return (
      <div className="space-y-2">
        <Text>{t('model.listFailed')}</Text>
        {stored && <Text>{stored}</Text>}
      </div>
    )
  return (
    <div className="space-y-6">
      {stored === null && <Text>{t('model.pick')}</Text>}
      {stored !== null && !models.some(({ id }) => id === stored) && <Text>{t('model.gone', { model: stored })}</Text>}
      <ModelForm
        action={saveModel}
        rows={models.map(({ id, name, prompt, completion, reads }) => ({ id, name, prompt, completion, reads }))}
        stored={stored}
      />
    </div>
  )
}

/** The conversations of the signed-in user. They stay without a key and without a model. */
async function Conversations({ day }: { day: Intl.DateTimeFormat }) {
  const t = await getTranslations('assistant.conversations')
  const conversations = await conversationsOf()

  return (
    <section aria-label={t('title')} className="space-y-4">
      <Subheading>{t('title')}</Subheading>
      {conversations.length === 0 ? (
        <Text>{t('none')}</Text>
      ) : (
        <ul role="list" className="divide-y divide-zinc-950/5 dark:divide-white/5">
          {conversations.map(({ id, title, at }) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <Text className="min-w-0 break-words">
                <TextLink href={`/assistant/${id}`}>{title ?? t('unreadable')}</TextLink> · {day.format(at)}
              </Text>
              <DeleteConversationForm action={deleteConversation} conversation={id} listed={title ?? t('unreadable')} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

async function Spent({ household, zone }: { household: string; zone: string }) {
  const t = await getTranslations('assistant')
  const locale = await getLocale()
  const spent = await spentIn(household, zone)
  const number = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  // Not as a currency, which would be written US$ in two of the languages.
  const show = (amount?: string) => amount && `$${number.format(Number(amount))}`
  const monthName = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' })

  return (
    <section aria-label={t('spent.title')} className="space-y-4">
      <Subheading>{t('spent.title')}</Subheading>
      {spent === null ? (
        <Text>{t('spent.none')}</Text>
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableCell />
              {spent.months.map((month) => (
                <TableHeader key={month} className="text-right">
                  {monthName.format(new Date(`${month}-01T00:00:00Z`))}
                </TableHeader>
              ))}
              <TableHeader className="text-right">{t('spent.total')}</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {[...spent.users, { ...spent.total, name: t('spent.total') }].map(({ user, name, amounts, total }) => (
              <TableRow key={user} className={user === null ? 'font-medium' : undefined}>
                <TableCell>{name}</TableCell>
                {amounts.map((amount, index) => (
                  <TableCell key={spent.months[index]} className="text-right tabular-nums">
                    {show(amount)}
                  </TableCell>
                ))}
                <TableCell className="text-right font-medium tabular-nums">{show(total)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  )
}

type Props = { searchParams?: Promise<Record<string, string | string[] | undefined>> }

export default async function AssistantPage({ searchParams }: Props) {
  const user = await requireUser()
  const household = user.householdId
  const t = await getTranslations('assistant')
  if (!(await can('assistant.settings.view', { household })))
    return (
      <>
        <PageHeader title={t('title')} />
        <Denied />
      </>
    )

  const settings = await settingsOf(household)
  const zone = await ownZone()
  const day = new Intl.DateTimeFormat(await getLocale(), { dateStyle: 'medium', timeZone: zone })
  const file = (await searchParams)?.file
  const kept = typeof file === 'string' ? await fileInfo(file) : null

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-10">
        <Text>{t('privacy')}</Text>
        {settings.state === 'set' && settings.model !== null && (
          <ChatForm action={askAction} kept={kept ? { id: String(file), name: kept.name } : undefined} />
        )}
        <Conversations day={day} />
        <div className="space-y-6">
          {settings.state === 'noKey' && <Text>{t('noKey')}</Text>}
          {settings.state === 'unreadable' && <Text>{t('key.unreadable')}</Text>}
          {settings.state === 'set' && (
            <Text>{t('key.set', { end: settings.end, name: settings.by, date: day.format(settings.at) })}</Text>
          )}
          <KeyForm
            key={settings.state === 'noKey' ? '' : settings.at.toISOString()}
            action={saveKey}
            button={settings.state === 'set' ? 'key.replace' : 'key.save'}
          />
          {settings.state !== 'noKey' && <RemoveKeyForm action={removeKey} />}
        </div>
        {/* The rest does not wait for OpenRouter. */}
        {settings.state === 'set' && (
          <Suspense
            fallback={
              <div role="status">
                <Text>{t('model.loading')}</Text>
              </div>
            }
          >
            <ModelPart list={householdModels(household)} stored={settings.model} />
          </Suspense>
        )}
        <Spent household={household} zone={zone} />
      </div>
    </>
  )
}
