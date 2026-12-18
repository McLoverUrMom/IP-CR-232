import type { ExportFile } from './exports'

export type Instance = {
  id: string
  batch_id: string
  batch_number: string
  product_name: string
  barcode: string
  status: 'ACTIVE' | 'REVOKED'
  created_at: string
  revoked_at: string | null
  revocation_reason: string | null
}

export type Revocation = Pick<Instance, 'id' | 'status' | 'revoked_at' | 'revocation_reason'>

export const uuidPattern = '[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}'
export const isUuid = (id: string) => new RegExp('^' + uuidPattern + '$').test(id)

export function reasonError(reason: string) {
  if (!reason.trim() || Array.from(reason.trim()).length > 1000) {
    return 'Укажите причину отзыва длиной от 1 до 1000 символов.'
  }
  if (/(?:[a-f0-9]{8}-?){3}[a-f0-9]{8}/i.test(reason)) {
    return 'Уберите PAS-ID из причины отзыва.'
  }
}

export type Instances = {
  items: Instance[]
  total: number
  page: number
  page_size: number
}

export type Generation = {
  batch_id: string
  quantity: number
  remaining_count: number
  codes: string[]
  files?: ExportFile[]
}

export function codeQuery(search: string) {
  const raw = new URLSearchParams(search)
  const query = new URLSearchParams()
  const batch = raw.get('batch_id')
  if (batch) query.set('batch_id', batch)
  const id = raw.get('code_id')?.trim()
  if (id && isUuid(id)) query.set('code_id', id)
  const page = Number(raw.get('page'))
  const size = Number(raw.get('page_size'))
  query.set('page', Number.isSafeInteger(page) && page > 0 ? String(page) : '1')
  query.set('page_size', Number.isInteger(size) && size > 0 && size <= 100 ? String(size) : '20')
  return query
}

export function generationLimit(remaining: number) {
  return Math.max(0, Math.min(1000, remaining))
}

export function validQuantity(quantity: number, remaining: number) {
  return Number.isInteger(quantity) && quantity >= 1 && quantity <= generationLimit(remaining)
}

export function validResponse(result: Generation, batch: string, quantity: number) {
  return result.batch_id === batch && result.quantity === quantity &&
    Number.isInteger(result.remaining_count) && result.remaining_count >= 0 &&
    Array.isArray(result.codes) && result.codes.length === quantity &&
    result.codes.every(value => typeof value === 'string' && value.length > 0)
}
