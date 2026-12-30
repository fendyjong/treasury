import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { countries } from '@/modules/access/countries'
import { everyone } from '@/modules/access/server'
import { StartForm, UserForms } from '@/modules/access/server-forms'
import { getLocale, getTranslations } from 'next-intl/server'

export default async function ServerPage() {
  const user = await requireUser()
  if (!user.serverAdmin) return <Denied />
  const t = await getTranslations('server')
  const people = await getTranslations('people')
  const names = new Intl.DisplayNames(await getLocale(), { type: 'region' })
  const households = await everyone()

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-10">
        <Text>{t('intro')}</Text>
        <section className="space-y-4">
          <Subheading>{t('start.title')}</Subheading>
          <Text>{t('start.hint')}</Text>
          <StartForm countries={countries.map((code) => ({ code, name: names.of(code) ?? code }))} />
        </section>
        {households.map(({ id, name, from, noAdmin, users }) => (
          <section key={id} aria-label={name} className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Subheading>{name}</Subheading>
              {noAdmin && <Badge color="amber">{t('noAdmin')}</Badge>}
            </div>
            {from !== null && <Text>{t('from', { household: from })}</Text>}
            {users.length === 0 ? (
              <Text>{t('empty')}</Text>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>{t('name')}</TableHeader>
                    <TableHeader>{t('username')}</TableHeader>
                    <TableHeader>{t('role')}</TableHeader>
                    <TableHeader>{t('state.label')}</TableHeader>
                    <TableHeader />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {users.map((one) => {
                    const isOther = id !== user.householdId
                    const mayOverrule = isOther && one.state === 'on' && one.role === 'admin'
                    const may = {
                      reset: isOther && one.state !== 'off' && !one.serverAdmin,
                      switchOff: mayOverrule && one.objected.includes('user_off'),
                      takeRole: mayOverrule && one.objected.includes('role_take'),
                    }
                    return (
                      <TableRow key={one.id}>
                        <TableCell>{one.name}</TableCell>
                        <TableCell>{one.username}</TableCell>
                        <TableCell>{people(`role.${one.role}`)}</TableCell>
                        <TableCell>{t(`state.${one.state}`)}</TableCell>
                        <TableCell>
                          <UserForms id={one.id} name={one.name} may={may} />
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </section>
        ))}
      </div>
    </>
  )
}
