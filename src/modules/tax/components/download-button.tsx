'use client'

import { Button } from '@/components/catalyst/button'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Saves a spreadsheet that the page holds already: `file` is its bytes as base64. */
export function DownloadButton({ name, file, children }: { name: string; file: string; children: React.ReactNode }) {
  const save = () => {
    const bytes = Uint8Array.from(atob(file), (character) => character.charCodeAt(0))
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([bytes], { type: XLSX }))
    link.download = name
    link.click()
    // Not at once: the browser of a phone may still be reading it.
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  }

  return (
    <Button type="button" onClick={save}>
      {children}
    </Button>
  )
}
