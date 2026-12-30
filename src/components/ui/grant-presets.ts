export const presets = ['view', 'bookkeeping', 'everything'] as const

/**
 * The actions that a preset ticks: it goes by the last word of an action's name. Papers of identity are not given along
 * with other things by one click, except by "Everything".
 */
export function presetActions(preset: (typeof presets)[number], names: string[]): string[] {
  if (preset === 'everything') return names
  const others = names.filter((name) => !name.startsWith('documents.personal.'))
  const offered = others.length > 0 ? others : names
  return offered.filter((name) => (preset === 'view' ? name.endsWith('.view') : !name.endsWith('.delete')))
}
