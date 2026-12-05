import config from '../../brief.json'

export const meta = config
export const routes = ['/', '/records', '/workbench', '/handoff', '/shift-check'] as const
export const navItems = [
  { path: routes[0], label: meta.modules[0] },
  { path: routes[1], label: meta.modules[1] },
  { path: routes[2], label: meta.modules[2] },
  { path: routes[3], label: meta.modules[3] },
  { path: routes[4], label: '铺线核米' },
] as const
export const roles = [
  { value: 'operator', label: '录入员' },
  { value: 'reviewer', label: '复核员' },
  { value: 'reader', label: '访客' },
] as const

export function numberLabel(value: number) {
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value)
}

export function rowTime(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
}
