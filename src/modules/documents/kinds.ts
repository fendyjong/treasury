/** What a document can be, in the order they are listed. Any of them can be a person's or a household's. */
export const kinds = [
  'identity_card',
  'birth_certificate',
  'household_register',
  'passport',
  'driving_licence',
  'tax_card',
  'marriage_certificate',
  'diploma',
  'insurance',
  'residence_permit',
  'other',
] as const

/** What a document is called on the screen: its kind, and its name when it has one. `t` reads the texts of `documents`. */
export const labelOf = (t: (key: string) => string, { kind, name }: { kind: string; name: string | null }) =>
  name ? `${t(`kind.${kind}`)} · ${name}` : t(`kind.${kind}`)
