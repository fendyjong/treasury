import { Heading } from '@/components/catalyst/heading'
import { Text, TextLink } from '@/components/catalyst/text'
import { currentUser } from '@/modules/access/check'
import { SignInForm } from '@/modules/access/sign-in-form'
import { getTranslations } from 'next-intl/server'
import { redirect } from 'next/navigation'

export default async function SignInPage() {
  if (await currentUser()) redirect('/')
  const t = await getTranslations('access.signIn')
  const account = await getTranslations('account')

  return (
    <div className="space-y-8">
      <Heading>{t('title')}</Heading>
      <SignInForm />
      <Text>
        <TextLink href="/sign-in/reset">{account('reset.link')}</TextLink>
      </Text>
      <Text>
        <TextLink href="/sign-in/setup">{t('firstTime')}</TextLink>
      </Text>
    </div>
  )
}
