'use client'

import { Button } from '@/components/catalyst/button'
import clsx from 'clsx'
import { useLayoutEffect, useRef, type ComponentProps } from 'react'

type ButtonProps = Extract<ComponentProps<typeof Button>, { href?: never }>
type Props = { pending: boolean; disabled?: never } & ButtonProps

/** Moves the focus to the first heading of the nearest section that is still there and has one, else of the page. */
function focusHeading(sections: Element[]) {
  const places = [...sections.filter((section) => section.isConnected), document.querySelector('main')]
  const heading = places.map((place) => place?.querySelector<HTMLElement>('h1, h2, h3')).find((heading) => heading)
  heading?.setAttribute('tabindex', '-1')
  heading?.focus()
}

/**
 * A button that waits for an answer. It is never `disabled`, because the browser takes the focus from a disabled button;
 * a press while it waits does nothing. When the answer takes it from the page, the focus goes to the heading above it.
 */
export function PendingButton({ pending, onClick, ...props }: Props) {
  const ref = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    const button = ref.current
    return () => {
      // A dialog gives the focus back itself.
      if (!button || button.closest('[role="dialog"]')) return
      // Enter in a field sends the form too, so the focus may be in any field of it.
      if (!(button.form ?? button).contains(document.activeElement)) return
      const sections: Element[] = []
      for (let at = button.closest('section'); at; at = at.parentElement?.closest('section') ?? null) sections.push(at)
      // The page still stands as it was; the change is done when this runs.
      queueMicrotask(() => focusHeading(sections))
    }
  }, [])

  return (
    <Button
      type="submit"
      {...props}
      ref={ref}
      aria-disabled={pending || undefined}
      className={clsx(props.className, 'aria-disabled:opacity-50')}
      onClick={(event) => (pending ? event.preventDefault() : onClick?.(event))}
    />
  )
}
