import { AuthLayout } from '@/components/catalyst/auth-layout'
import { LanguageSwitcher } from '@/components/ui/language-switcher'

export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthLayout>
      <div className="w-full max-w-sm space-y-10">
        {children}
        <LanguageSwitcher />
      </div>
    </AuthLayout>
  )
}
