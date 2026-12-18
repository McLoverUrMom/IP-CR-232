import type { Verification } from './verification'

export type StatisticsRoute = '/manufacturer/statistics' | '/admin/statistics'
export type Period = { date_from: string; date_to: string }
export type Statistics = Period & {
  products: number
  batches: number
  generated_codes: number
  revoked_codes: number
  checked_codes: number
  checks: number
  repeated: number
  suspicious: number
  results: Record<Verification['result'], number>
  risks: Record<NonNullable<Verification['risk_level']>, number>
  daily: { date: string; checks: number }[]
  users?: number
  manufacturers?: number
  pending_applications?: number
}

const day = 86400000
const iso = (date: Date) => date.toISOString().slice(0, 10)

export function preset(days: number, now = new Date()): Period {
  return { date_from: iso(new Date(now.getTime() - (days - 1) * day)), date_to: iso(now) }
}

export function periodError(period: Period) {
  const from = Date.parse(period.date_from)
  const to = Date.parse(period.date_to)
  if (!Number.isFinite(from) || !Number.isFinite(to) ||
    iso(new Date(from)) !== period.date_from || iso(new Date(to)) !== period.date_to) {
    return 'Укажите обе даты.'
  }
  if (from > to) return 'Начальная дата должна быть не позднее конечной.'
  if (to - from >= 3660 * day) return 'Выберите период не более 3 660 дней.'
}

export function weekdayTotals(daily: Statistics['daily']) {
  const labels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
  const days = labels.map(name => ({ name, checks: 0 }))
  for (const item of daily) days[(new Date(item.date).getUTCDay() + 6) % 7].checks += item.checks
  return days
}
