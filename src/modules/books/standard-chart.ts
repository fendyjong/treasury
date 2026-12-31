export const types = ['asset', 'liability', 'equity', 'income', 'expense'] as const
export const flows = ['operating', 'investing', 'financing'] as const
export type AccountType = (typeof types)[number]
export type Flow = (typeof flows)[number]

/** The cash-flow group an account gets from its type. */
export const flowOfType: Record<AccountType, Flow> = {
  asset: 'investing',
  liability: 'financing',
  equity: 'financing',
  income: 'operating',
  expense: 'operating',
}

/** What new books start with. `name` is a key of the screen text `books.chart`. */
export const standardChart: { code: string; name: string; type: AccountType; isCash?: boolean; flow: Flow }[] = [
  // The group of a cash account is never used.
  { code: '1000', name: 'cash', type: 'asset', isCash: true, flow: 'operating' },
  { code: '1100', name: 'bank', type: 'asset', isCash: true, flow: 'operating' },
  { code: '1200', name: 'receivables', type: 'asset', flow: 'operating' },
  { code: '1500', name: 'fixedAssets', type: 'asset', flow: 'investing' },
  { code: '1600', name: 'investments', type: 'asset', flow: 'investing' },
  { code: '2000', name: 'payables', type: 'liability', flow: 'operating' },
  { code: '2500', name: 'loans', type: 'liability', flow: 'financing' },
  { code: '3000', name: 'equity', type: 'equity', flow: 'financing' },
  { code: '4000', name: 'income', type: 'income', flow: 'operating' },
  { code: '4100', name: 'otherIncome', type: 'income', flow: 'operating' },
  { code: '5000', name: 'expenses', type: 'expense', flow: 'operating' },
  { code: '5100', name: 'taxes', type: 'expense', flow: 'operating' },
]

/** What the first account in another currency brings along: where a gain and a loss from its rates go. */
export const exchangeAccounts = [
  { code: '4900', name: 'exchangeGain', type: 'income', flow: 'operating' },
  { code: '5900', name: 'exchangeLoss', type: 'expense', flow: 'operating' },
] as const
