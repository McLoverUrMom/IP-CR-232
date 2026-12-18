export const statuses = {
  PENDING: 'На рассмотрении',
  APPROVED: 'Подтверждена',
  REJECTED: 'Отклонена',
  SUSPENDED: 'Доступ приостановлен',
}

export type Application = {
  company_name: string
  country: string
  description: string
  website: string | null
  contact_info: string
  registration_info: string
}

export type Manufacturer = Application & {
  id: string
  user_id: string
  created_at: string
  verified_at: string | null
  status: keyof typeof statuses
  rejection_reason: string | null
}

export type Decision = { status: 'REJECTED'; rejection_reason: string }
  | { status: 'APPROVED' | 'SUSPENDED' }

export function readApplication(form: FormData): Application {
  const value = (key: keyof Application) => String(form.get(key) ?? '').trim()
  return {
    company_name: value('company_name'),
    description: value('description'),
    country: value('country'),
    contact_info: value('contact_info'),
    website: value('website') || null,
    registration_info: value('registration_info'),
  }
}

export function validWebsite(site: string) {
  if (!/^https?:\/\//i.test(site) || /\s/.test(site) || !URL.canParse(site)) return false
  const url = new URL(site)
  return !url.username && !url.password
}

export function applicationError(data: Application) {
  if (Object.values(data).includes('')) return 'Заполните обязательные поля. Одних пробелов недостаточно.'
  if (data.website && !validWebsite(data.website)) return 'Введите адрес сайта с http:// или https://.'
}

export function canOpenCabinet(role: string, company: Manufacturer | null) {
  return role === 'MANUFACTURER' && company?.status === 'APPROVED'
}
