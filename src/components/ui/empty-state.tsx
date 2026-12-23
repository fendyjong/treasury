import { Text } from '@/components/catalyst/text'

export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-8 rounded-lg border border-dashed border-zinc-950/15 px-6 py-16 text-center dark:border-white/15">
      <Text>{children}</Text>
    </div>
  )
}
