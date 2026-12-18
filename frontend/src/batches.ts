import type { Product } from './products'

export type BatchFields = {
  batch_number: string
  quantity: number
  production_date: string
  expiration_date: string | null
}

export type Batch = BatchFields & {
  id: string
  product_id: string
  product_name: string
  barcode: string
  created_at: string
  generated_count: number
  remaining_count: number
}

export type BatchList = {
  items: Batch[]
  total: number
  page: number
  page_size: number
  products: Pick<Product, 'id' | 'name' | 'barcode' | 'status'>[]
}

export function batchQuery(search: string) {
  const raw = new URLSearchParams(search)
  const query = new URLSearchParams()
  for (const key of ['q', 'product_id']) {
    const value = raw.get(key)?.trim()
    if (value) query.set(key, value)
  }
  const page = Number(raw.get('page'))
  const size = Number(raw.get('page_size'))
  query.set('page', Number.isSafeInteger(page) && page > 0 ? String(page) : '1')
  query.set('page_size', Number.isInteger(size) && size > 0 && size <= 48 ? String(size) : '12')
  return query
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function batchFields(form: FormData, generated: number): BatchFields | string {
  const value = (key: string) => String(form.get(key) ?? '').trim()
  const batch_number = value('batch_number')
  const quantity = Number(value('quantity'))
  const production_date = value('production_date')
  const expiration_date = value('expiration_date') || null

  if (!batch_number || Array.from(batch_number).length > 100) {
    return 'Введите номер партии длиной от 1 до 100 символов.'
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 2147483647) {
    return 'Количество должно быть целым числом от 1 до 2 147 483 647.'
  }
  if (quantity < generated) return 'Количество не может быть меньше числа уже созданных кодов.'
  if (!validDate(production_date) || (expiration_date && !validDate(expiration_date))) {
    return 'Проверьте даты производства и срока годности.'
  }
  if (expiration_date && expiration_date < production_date) {
    return 'Срок годности не может быть раньше даты производства.'
  }
  return { batch_number, quantity, production_date, expiration_date }
}
