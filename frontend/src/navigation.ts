import type { User } from './auth'

export const adminSections = [
  ['/admin/statistics', 'Статистика', 'chart'],
  ['/admin/users', 'Пользователи', 'users'],
  ['/admin/manufacturers', 'Производители', 'company'],
  ['/admin/applications', 'Заявки', 'file'],
  ['/products', 'Продукция', 'box'],
  ['/admin/codes', 'Идентификаторы', 'code'],
  ['/admin/history', 'Общая история', 'history'],
  ['/admin/suspicious', 'Подозрительная активность', 'alert'],
] as const

export const manufacturerSections = [
  ['/manufacturer', 'Моя компания', 'company'],
  ['/manufacturer/statistics', 'Статистика', 'chart'],
  ['/products', 'Каталог продукции', 'box'],
  ['/batches', 'Партии', 'layers'],
  ['/codes', 'Экземпляры', 'code'],
  ['/codes/generate', 'Создать коды', 'add'],
  ['/manufacturer/history', 'История продукции', 'history'],
  ['/manufacturer/suspicious', 'Подозрительная активность', 'alert'],
] as const

export function sectionsFor(role?: User['role']) {
  if (role === 'ADMIN') return adminSections
  if (role === 'MANUFACTURER') return manufacturerSections
  return []
}

export function currentSection(page: string, role?: User['role']) {
  return sectionsFor(role).find(([href]) => page === href ||
    (['/products', '/batches'].includes(href) && page.startsWith(href + '/')))?.[0]
}
