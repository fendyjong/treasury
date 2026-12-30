import { Heading } from '@/components/catalyst/heading'
import { Text } from '@/components/catalyst/text'
import { freshKey } from '@/modules/access/credentials'
import { deviceReset, type DeviceReset } from '@/modules/access/reset'
import { AskForm, FinishForm, StartAgainForm } from '@/modules/access/reset-forms'
import { getFormatter, getTranslations } from 'next-intl/server'

/** For somebody who cannot sign in, and for a user who still is signed in on this device, so nobody is sent away. */
export default async function ResetPage() {
  const reset = await deviceReset()
  const t = await getTranslations('account.reset')

  return (
    <div className="space-y-8">
      <Heading>{t('title')}</Heading>
      {reset.state === 'none' ? (
        <AskForm />
      ) : reset.state === 'usable' ? (
        <FinishForm username={reset.username} start={await freshKey(reset.username)} />
      ) : (
        <>
          <Text>{await textOf(reset)}</Text>
          <StartAgainForm />
        </>
      )}
    </div>
  )
}

async function textOf(reset: Exclude<DeviceReset, { state: 'none' | 'usable' }>) {
  const t = await getTranslations('account.reset')
  switch (reset.state) {
    case 'open':
      return t('tell', { code: reset.code })
    case 'waits':
      return t('wait', { date: await timeOf(reset.from) })
    case 'refused':
      return t('refused', { date: await timeOf(reset.from) })
    default:
      return t(reset.state)
  }
}

/** In the zone set for the server, named as the setting has it: `timeZoneName` gives an offset in some languages. */
async function timeOf(time: Date) {
  const timeZone = process.env.TZ || 'UTC'
  const format = await getFormatter()
  return `${format.dateTime(time, { dateStyle: 'long', timeStyle: 'short', timeZone })} (${timeZone})`
}
