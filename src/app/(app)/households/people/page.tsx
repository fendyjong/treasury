import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text, TextLink } from '@/components/catalyst/text'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { renameTaxpayer } from '@/modules/access/households'
import { peoplePage } from '@/modules/access/people-data'
import { RenameTaxpayerForm } from '@/modules/access/taxpayer-forms'
import { getTranslations } from 'next-intl/server'
import {
  AddUserForm,
  DeleteHouseholdForm,
  NameServerAdminForm,
  RoleForm,
  SuccessorForm,
  SwitchUserForm,
  TakeServerAdminForm,
} from './people-forms'

export default async function PeoplePage() {
  await requireUser()
  const { isAdmin, users, others, switchedOff, kept, successor, successorOf, emptyHouseholds, serverAdmins } =
    await peoplePage()
  const t = await getTranslations('people')

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-10">
        <section className="space-y-2">
          <Text>
            <TextLink href="/households/requests">{t('requests.title')}</TextLink>
          </Text>
          <Text>
            <TextLink href="/households/new">{t('move.title')}</TextLink>
          </Text>
        </section>

        <section className="space-y-4">
          <Subheading>{t('successor.title')}</Subheading>
          <Text>{t('successor.hint')}</Text>
          <Text>
            <Strong>{successor ?? t('successor.none')}</Strong>
          </Text>
          <SuccessorForm />
          {successorOf.length > 0 && (
            <>
              <Text>{t('successor.of')}</Text>
              <ul>
                {successorOf.map(({ id, name }) => (
                  <li key={id}>
                    <Text>{name}</Text>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section aria-label={t('role.title')}>
          <Subheading>{t('role.title')}</Subheading>
          <ul className="mt-4 max-w-md space-y-6">
            {users.map(({ id, name, role, maySetRole }) => (
              <li key={id} className="space-y-2">
                <Text>
                  <Strong>{name}</Strong> · {t(`role.${role}`)}
                </Text>
                {maySetRole && <RoleForm id={id} name={name} role={role} />}
              </li>
            ))}
          </ul>
        </section>

        {isAdmin && (
          <section className="space-y-4">
            <Subheading>{t('users.add')}</Subheading>
            <AddUserForm />
          </section>
        )}

        {(isAdmin || switchedOff.length > 0) && (
          <section className="space-y-4">
            <Subheading>{t(isAdmin ? 'users.offOn' : 'users.switchedOff')}</Subheading>
            {isAdmin && <SwitchUserForm others={others} />}
            {isAdmin && switchedOff.length > 0 && <Text>{t('users.switchedOff')}</Text>}
            {switchedOff.length > 0 && (
              <ul>
                {switchedOff.map(({ id, name, username }) => (
                  <li key={id}>
                    <Text>
                      {name} ({username})
                    </Text>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {serverAdmins && (
          <section aria-label={t('server.title')} className="space-y-4">
            <Subheading>{t('server.title')}</Subheading>
            <Text>{t('server.hint')}</Text>
            <ul className="max-w-md space-y-6">
              {serverAdmins.map(({ id, name, username, off, own }) => (
                <li key={id} className="space-y-2">
                  <Text>
                    {name} ({username}){off && ` · ${t('users.switchedOff')}`}
                  </Text>
                  {!own && <TakeServerAdminForm username={username} name={name} />}
                </li>
              ))}
            </ul>
            <NameServerAdminForm />
          </section>
        )}

        {kept.length > 0 && (
          <section aria-label={t('users.kept')}>
            <Subheading>{t('users.kept')}</Subheading>
            <ul className="mt-4 max-w-md space-y-6">
              {kept.map(({ id, name, household }) => (
                <li key={id} className="space-y-2">
                  <Text>
                    <Strong>{name}</Strong> · {household}
                  </Text>
                  <RenameTaxpayerForm action={renameTaxpayer} id={id} name={name} />
                  <Text className="flex gap-4">
                    <TextLink href={`/households/taxpayers/${id}/access`} aria-label={`${t('users.access')}: ${name}`}>
                      {t('users.access')}
                    </TextLink>
                    <TextLink
                      href={`/households/taxpayers/${id}/keeper`}
                      aria-label={`${t('handOver.title')}: ${name}`}
                    >
                      {t('handOver.title')}
                    </TextLink>
                  </Text>
                </li>
              ))}
            </ul>
          </section>
        )}

        {emptyHouseholds.length > 0 && (
          <section>
            <Subheading>{t('move.empty')}</Subheading>
            <ul className="mt-4 space-y-6">
              {emptyHouseholds.map(({ id, startedOn }) => {
                const label = t('move.emptyOne', { date: startedOn })
                return (
                  <li key={id} className="space-y-2">
                    <Text>{label}</Text>
                    <DeleteHouseholdForm id={id} label={label} />
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}
