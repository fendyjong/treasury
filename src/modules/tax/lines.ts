import type { AccountType } from '@/modules/books/standard-chart'

export type TaxLine = {
  /** Stored on the account, and a key of the screen text `tax.line`. */
  key: string
  types: AccountType[]
  /** The part of the form it belongs to, in the language of the form. */
  form: string | null
}

type Account = { type: AccountType; is_cash: boolean }

/** Says that somebody has decided that the account does not count for tax. The only line a cash account may have. */
export const NOT_FOR_TAX = 'notForTax'

/** The tax lines of each country, by its code, in the order of the file. */
const ofCountry: Record<string, TaxLine[]> = {
  ID: [
    { key: 'employment', types: ['income'], form: 'Lampiran 1: Penghasilan neto dalam negeri dari pekerjaan' },
    { key: 'turnover', types: ['income'], form: 'Lampiran 3B: Rekapitulasi peredaran bruto (PPh final)' },
    { key: 'otherIncome', types: ['income'], form: 'Lampiran 3A-4: Penghasilan neto dalam negeri lainnya' },
    { key: 'finalIncome', types: ['income'], form: 'Lampiran 2: Penghasilan yang dikenakan PPh bersifat final' },
    { key: 'exemptIncome', types: ['income'], form: 'Lampiran 2: Penghasilan yang tidak termasuk objek pajak' },
    { key: 'foreignIncome', types: ['income'], form: 'Lampiran 2: Penghasilan neto luar negeri' },
    { key: 'wages', types: ['expense'], form: 'SPT Masa PPh Pasal 21/26: penghasilan bruto' },
    { key: 'businessCost', types: ['expense'], form: null },
    { key: 'deduction', types: ['expense'], form: 'Lampiran 5: Pengurang penghasilan neto' },
    {
      key: 'taxCredit',
      types: ['expense', 'asset'],
      form: 'Lampiran 1: Daftar bukti pemotongan/pemungutan PPh',
    },
    { key: 'withheld', types: ['liability'], form: 'SPT Masa PPh Pasal 21/26: PPh yang dipotong' },
    { key: NOT_FOR_TAX, types: ['income', 'expense', 'asset', 'liability'], form: null },
  ],
}

/** The tax lines of a country; null for one whose tax reports are not built. */
export const linesOf = (country: string) => ofCountry[country] ?? null

/** The lines among those of a country that an account may be given. */
export const linesFor = (lines: TaxLine[], { type, is_cash }: Account) =>
  lines.filter(({ key, types }) => types.includes(type) && (!is_cash || key === NOT_FOR_TAX))

/** The line an account has, or null: also when the stored one is none that the account may be given here. */
export const lineOf = (lines: TaxLine[], account: Account & { tax_line: string | null }) =>
  linesFor(lines, account).find(({ key }) => key === account.tax_line)?.key ?? null
