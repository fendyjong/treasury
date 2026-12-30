'use client'

import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { createContext, useContext, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

const Told = createContext<(closed: boolean) => void>(() => {})

/** Says whether the answer to a form was that its request is closed already. Outside a `ClosedNotice` it does nothing. */
export const useToldClosed = () => useContext(Told)

/** Says above the lists that a request was closed already, because its form leaves the page together with the refusal. */
export function ClosedNotice({ children }: { children: React.ReactNode }) {
  const t = useTranslations('people')
  const [isClosed, setIsClosed] = useState(false)
  const frame = useRef(0)

  const say = (closed: boolean) => {
    cancelAnimationFrame(frame.current)
    // Emptied on the page before the next frame fills it, so a second such answer is read out again.
    flushSync(() => setIsClosed(false))
    if (closed) frame.current = requestAnimationFrame(() => setIsClosed(true))
  }

  return (
    <Told value={say}>
      <FormError text={isClosed ? t('requests.closed') : undefined} />
      {children}
    </Told>
  )
}
