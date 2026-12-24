// A colour per class type, so the week reads at a glance.
const COLOURS: [prefix: string, scheme: string][] = [
  ['BUILD + BREATHE', 'teal'],
  ['BURN JUMPBOARD', 'pink'],
  ['BEGIN', 'green'],
  ['BUILD', 'blue'],
  ['BURN', 'orange'],
  ['BREATHE', 'purple'],
]

export function categoryScheme(category: string): string {
  return COLOURS.find(([prefix]) => category.startsWith(prefix))?.[1] ?? 'gray'
}
