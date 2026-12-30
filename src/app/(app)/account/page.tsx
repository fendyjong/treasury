import { Subheading } from '@/components/catalyst/heading'
import { Text, TextLink } from '@/components/catalyst/text'
import { PageHeader } from '@/components/ui/page-header'
import { AuthenticatorForm, PasswordForm } from '@/modules/access/account-forms'
import { requireUser } from '@/modules/access/check'
import { freshKey } from '@/modules/access/credentials'
import { getTranslations } from 'next-intl/server'

export default async function AccountPage() {
  const user = await requireUser()
  const t = await getTranslations('account.account')

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-10">
        <section aria-label={t('changePassword')}>
          <Subheading>{t('changePassword')}</Subheading>
          <PasswordForm username={user.username} />
        </section>
        <section aria-label={t('changeAuthenticator')}>
          <Subheading>{t('changeAuthenticator')}</Subheading>
          <AuthenticatorForm username={user.username} start={await freshKey(user.username)} />
        </section>
        <Text>
          <TextLink href="/sign-in/reset">{t('lost')}</TextLink>
        </Text>
      </div>
    </>
  )
}
