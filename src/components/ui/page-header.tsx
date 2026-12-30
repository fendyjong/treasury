import { Heading } from '@/components/catalyst/heading'

export function PageHeader({ title }: { title: string }) {
  return (
    <header className="border-b border-zinc-950/10 pb-6 dark:border-white/10">
      <Heading>{title}</Heading>
    </header>
  )
}
