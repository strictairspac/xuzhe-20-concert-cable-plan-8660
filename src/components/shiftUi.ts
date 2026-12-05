const SHIFT_COLORS: Record<string, string> = {
  甲班: '#0e7490',
  乙班: '#b45309',
  丙班: '#15803d',
  丁班: '#7c3aed',
  戊班: '#be123c',
}

export function shiftColor(shift: string): string {
  const known = SHIFT_COLORS[shift]
  if (known) return known
  let hash = 0
  for (const char of shift) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return `hsl(${hash % 360} 42% 42%)`
}

export function shiftColorSoft(shift: string): string {
  return `color-mix(in srgb, ${shiftColor(shift)} 16%, var(--panel))`
}
