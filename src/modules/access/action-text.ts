/**
 * The key of an action's screen text, all namespaces included: `books.account.post` has `books.actions.account.post`.
 * With `title` as its last word it is the heading of that kind of record.
 */
export const actionTextKey = (action: string) => action.replace('.', '.actions.')
