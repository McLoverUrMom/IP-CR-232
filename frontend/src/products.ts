import type { User } from './auth'
import type { Manufacturer } from './manufacturer'

export const categories = [
  'Парфюмерия', 'Декоративная косметика', 'Уход за кожей',
  'Уход за волосами', 'Средства личной гигиены', 'Прочая косметика',
]
export const units = ['мл', 'л', 'г', 'кг']
export type CompanyOption = Pick<Manufacturer, 'id' | 'company_name'>
export type Product = {
  id: string
  manufacturer_id: string
  manufacturer_name: string
  name: string
  brand: string
  category: string
  barcode: string
  description: string
  country: string
  image_url: string
  amount: string | null
  unit: string | null
  status: 'ACTIVE' | 'ARCHIVED'
  created_at: string
}

export type Catalog = {
  items: Product[]
  total: number
  page: number
  page_size: number
  manufacturers: CompanyOption[]
}

export function catalogQuery(search: string) {
  const raw = new URLSearchParams(search)
  const result = new URLSearchParams()
  for (const field of ['q', 'manufacturer_id', 'category']) {
    const value = raw.get(field)?.trim()
    if (value) result.set(field, value)
  }
  result.set('status', raw.get('status') === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE')
  const page = Number(raw.get('page'))
  const size = Number(raw.get('page_size'))
  result.set('page', Number.isSafeInteger(page) && page > 0 ? String(page) : '1')
  result.set('page_size', Number.isInteger(size) && size > 0 && size <= 48 ? String(size) : '12')
  return result
}

export function canManage(user: User | null, company: Manufacturer | null, product?: Product) {
  if (user?.status !== 'ACTIVE') return false
  if (user.role === 'ADMIN') return true
  return user.role === 'MANUFACTURER' && company?.status === 'APPROVED'
    && company.user_id === user.id && (!product || product.manufacturer_id === company.id)
}

export function validBarcode(code: string) {
  if (!/^[0-9]{13}$/.test(code)) return false
  return Array.from(code).reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0
}

export function imageError(file: File) {
  if (!file.size || file.size > 5 * 1024 * 1024) return 'Выберите непустой файл размером до 5 МиБ.'
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Выберите фотографию JPEG, PNG или WebP.'
}

export function prepareProduct(form: FormData, editing: boolean) {
  for (const key of ['name', 'brand', 'country', 'description', 'category', 'barcode']) {
    const text = String(form.get(key) ?? '').trim()
    if (!text) return 'Заполните обязательные поля.'
    form.set(key, text)
  }
  if (!validBarcode(String(form.get('barcode')))) {
    return 'Проверьте EAN-13. Нужны 13 цифр с правильной контрольной цифрой.'
  }
  const amount = String(form.get('amount') ?? '').trim().replace(',', '.')
  const unit = String(form.get('unit') ?? '')
  if (!!amount !== !!unit) return 'Укажите и количество, и единицу измерения или оставьте оба поля пустыми.'
  if (amount && (!/^\d{1,9}(\.\d{1,3})?$/.test(amount) || Number(amount) <= 0 || !units.includes(unit))) {
    return 'Объём или масса должны быть больше нуля. Укажите до 9 цифр до запятой и до 3 после.'
  }
  form.set('amount', amount)
  const image = form.get('image')
  if (!(image instanceof File) || !image.name) {
    form.delete('image')
    if (!editing) return 'Добавьте фотографию товара.'
  } else {
    return imageError(image)
  }
}
