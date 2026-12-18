import type { Verification, InputMethod } from './verification'

export type HistoryRoute = '/history/me' | '/manufacturer/history' | '/admin/history'
  | '/manufacturer/suspicious' | '/admin/suspicious'

export type HistoryEntry = Omit<Verification, 'product'> & {
  id: string
  checked_at: string
  input_method: InputMethod
  product_id: string | null
  product_name: string | null
  barcode: string | null
  batch_number: string | null
  code_id: string | null
  user_id?: string
}

export type HistoryPage = {
  items: HistoryEntry[]
  total: number
  page: number
  page_size: number
}

export function historyQuery(search: string, route: HistoryRoute = '/history/me') {
  const raw = new URLSearchParams(search)
  const query = new URLSearchParams()
  for (const key of ['date_from', 'date_to']) {
    const value = raw.get(key)?.trim()
    if (value) query.set(key, value)
  }
  if (route.endsWith('/suspicious')) {
    const risk = raw.get('risk_level')
    if (risk === 'MEDIUM' || risk === 'HIGH') query.set('risk_level', risk)
  } else {
    const result = raw.get('result')
    if (result) query.set('result', result)
  }
  const page = Number(raw.get('page'))
  const size = Number(raw.get('page_size'))
  query.set('page', Number.isSafeInteger(page) && page > 0 ? String(page) : '1')
  query.set('page_size', Number.isInteger(size) && size > 0 && size <= 100 ? String(size) : '20')
  return query
}

export function registryPath(route: HistoryRoute, id: string | null) {
  if (route === '/history/me' || !id) return null
  return (route.startsWith('/admin/') ? '/admin/codes' : '/codes') + '?code_id=' + encodeURIComponent(id)
}
