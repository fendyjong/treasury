/** What a user typed as a user name, trimmed and in lower case; null when it breaks the rule for user names. */
export function cleanUsername(typed: string) {
  const username = typed.trim().toLowerCase()
  return /^[a-z0-9._-]{3,32}$/.test(username) ? username : null
}

/** A text a user typed, trimmed and without NUL characters, which the database refuses. */
export const cleanText = (typed: string) => typed.replaceAll('\0', '').trim()

/** The name of a user, a household or a taxpayer, trimmed; null when it has not 1 to 100 characters. */
export function cleanName(typed: string) {
  const name = cleanText(typed)
  const length = [...name].length
  return length >= 1 && length <= 100 ? name : null
}
