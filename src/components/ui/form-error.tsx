/** Why a form was not accepted. The place is there from the start, so a screen reader reads the text out when it comes. */
export function FormError({ text }: { text?: string }) {
  return (
    <p role="alert" className="text-base/6 text-red-600 empty:hidden sm:text-sm/6 dark:text-red-500">
      {text}
    </p>
  )
}
