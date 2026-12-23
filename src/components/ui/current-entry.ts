/** Whether a sidebar entry is the open page's: its own page or one below it, and home on `/` only. */
export function isCurrentEntry(href: string, pathname: string) {
  return pathname === href || (href !== '/' && pathname.startsWith(`${href}/`))
}
