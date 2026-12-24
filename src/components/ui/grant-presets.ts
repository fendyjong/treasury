export const presets = ['view', 'bookkeeping', 'everything'] as const

/** The actions that a preset ticks: it goes by the last word of an action's name. */
export function presetActions(preset: (typeof presets)[number], names: string[]): string[] {
  if (preset === 'view') return names.filter((name) => name.endsWith('.view'))
  if (preset === 'bookkeeping') return names.filter((name) => !name.endsWith('.delete'))
  return names
}
