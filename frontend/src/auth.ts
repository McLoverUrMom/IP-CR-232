import type { Application, Decision, Manufacturer } from './manufacturer'
import type { Catalog, Product } from './products'
import type { Batch, BatchFields, BatchList } from './batches'
import type { Generation, Instances, Revocation } from './codes'
import type { HistoryPage, HistoryRoute } from './history'
import type { Statistics, StatisticsRoute } from './statistics'
import type { ExportFormat } from './exports'
import type { InputMethod, Verification } from './verification'

export const roleNames = {
  BUYER: 'Покупатель',
  MANUFACTURER: 'Производитель',
  ADMIN: 'Администратор',
}

export type User = {
  id: string
  username: string
  email: string
  role: keyof typeof roleNames
  status: 'ACTIVE' | 'BLOCKED'
  created_at: string
}

type Credentials = { email: string; password: string }
type Registration = Credentials & { username: string; password_confirm: string }

export function apiBase(config: string | undefined, hostname: string) {
  const url = new URL(config || 'http://localhost:8000')
  const loopback = ['127.0.0.1', 'localhost']
  if (loopback.includes(hostname) && loopback.includes(url.hostname)) url.hostname = hostname
  return url.href.replace(/\/+$/, '')
}

export function profilePath(role: User['role']) {
  return '/' + role.toLowerCase() + '/profile'
}

export function resolvePage(path: string, user: User | null) {
  if (path === '/') return '/'
  if (path === '/verify') return user?.status === 'ACTIVE' ? path : '/login'
  if (path === '/history' || path === '/history/me') return user?.status === 'ACTIVE' ? '/history/me' : '/login'
  if (['/admin/history', '/admin/codes', '/admin/suspicious', '/admin/statistics', '/admin/users',
    '/admin/manufacturers', '/admin/applications'].includes(path)) {
    if (user?.status !== 'ACTIVE') return '/login'
    return user.role === 'ADMIN' ? path : profilePath(user.role)
  }
  if (path === '/manufacturer/statistics' || path === '/manufacturer/history' || path === '/manufacturer/suspicious' ||
    path === '/codes' || path === '/codes/generate' || /^\/batches(\/[^/]+(\/edit)?)?$/.test(path)) {
    if (user?.status !== 'ACTIVE') return '/login'
    return user.role === 'MANUFACTURER' ? path : profilePath(user.role)
  }
  if (path === '/products/new' || /^\/products\/[^/]+\/edit$/.test(path)) {
    if (user?.status !== 'ACTIVE') return '/login'
    return user.role === 'BUYER' ? '/products' : path
  }
  if (path === '/products' || /^\/products\/(barcode\/)?[^/]+$/.test(path)) return path
  if (['/manufacturer', '/manufacturer/application'].includes(path)) {
    if (user?.status !== 'ACTIVE') return '/login'
    if (user.role === 'ADMIN') return profilePath(user.role)
    return user.role === 'BUYER' ? '/manufacturer/application' : path
  }
  if (path === '/register' || path === '/login' || path === '/profile'
    || Object.keys(roleNames).some(role => path === '/' + role.toLowerCase() + '/profile')) {
    if (user?.status === 'ACTIVE') return profilePath(user.role)
    return path === '/register' ? '/register' : '/login'
  }
  return '/404'
}

export function nameError(username: string) {
  const length = Array.from(username.trim()).length
  if (length < 2 || length > 60) return 'Введите имя длиной от 2 до 60 символов.'
}

export function registrationError(data: Registration) {
  const error = nameError(data.username)
  if (error) return error
  const length = Array.from(data.password).length
  if (length < 12 || length > 128 || !data.password.trim()) {
    return 'Пароль должен содержать от 12 до 128 символов и не может состоять из одних пробелов.'
  }
  if (data.password !== data.password_confirm) return 'Пароли не совпадают.'
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function messageFor(error: unknown) {
  return error instanceof ApiError ? error.message : 'Не удалось связаться с сервером. Попробуйте ещё раз.'
}

export function sessionDenied(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403)
}

export function authClient(base: string, request = fetch) {
  async function send<T>(path: string, method: string, data?: object, timeout = 15000): Promise<T> {
    const headers = new Headers()
    if (method !== 'GET') headers.set('X-PAS-Request', '1')
    if (data && !(data instanceof FormData)) headers.set('Content-Type', 'application/json')
    const response = await request(base + path, {
      method, headers, credentials: 'include', cache: 'no-store',
      signal: AbortSignal.timeout(timeout),
      body: data instanceof FormData ? data : JSON.stringify(data),
    })
    if (!response.ok) {
      const problem = await response.json().catch(() => null)
      throw new ApiError(response.status, typeof problem?.detail === 'string'
        ? problem.detail : 'Не удалось выполнить запрос. Попробуйте ещё раз.')
    }
    return response.status === 204 ? undefined as T : response.json()
  }

  return {
    users: (query: URLSearchParams) =>
      send<{ items: User[]; page: number; page_size: number; total: number }>('/admin/users?' + query, 'GET'),
    setUserStatus: (id: string, status: User['status']) =>
      send<User>('/admin/users/' + encodeURIComponent(id) + '/status', 'PATCH', { status }),
    verify: (code: string, input_method: InputMethod) =>
      send<Verification>('/codes/verify', 'POST', { code, input_method }),
    statistics: (route: StatisticsRoute, query: URLSearchParams) =>
      send<Statistics>(route + (query.size ? '?' + query : ''), 'GET'),
    history: (route: HistoryRoute, query: URLSearchParams) => send<HistoryPage>(route + '?' + query, 'GET'),
    codes: (query: URLSearchParams, admin = false) =>
      send<Instances>((admin ? '/admin/codes?' : '/codes?') + query, 'GET'),
    revoke: (id: string, reason: string) =>
      send<Revocation>('/codes/' + encodeURIComponent(id) + '/revoke', 'PATCH', { reason: reason.trim() }),
    generate: (batch_id: string, quantity: number, formats: ExportFormat[] = []) => formats.length
      ? send<Generation>('/codes/export', 'POST', { batch_id, quantity, formats }, 120000)
      : send<Generation>('/codes/generate', 'POST', { batch_id, quantity }),
    batches: (query: URLSearchParams) => send<BatchList>('/batches?' + query, 'GET'),
    batch: (id: string) => send<Batch>('/batches/' + encodeURIComponent(id), 'GET'),
    createBatch: (product_id: string, fields: BatchFields) =>
      send<Batch>('/batches', 'POST', { ...fields, product_id }),
    updateBatch: (id: string, fields: BatchFields) =>
      send<Batch>('/batches/' + encodeURIComponent(id), 'PATCH', fields),
    catalog: (query: URLSearchParams) => send<Catalog>('/products?' + query, 'GET'),
    product: (id: string) => send<Product>('/products/' + encodeURIComponent(id), 'GET'),
    barcode: (code: string) => send<Product>('/products/barcode/' + encodeURIComponent(code), 'GET'),
    saveProduct: (form: FormData, id?: string) => id
      ? send<Product>('/products/' + encodeURIComponent(id), 'PATCH', form)
      : send<Product>('/products', 'POST', form),
    me: () => send<User>('/auth/me', 'GET'),
    login: ({ email, password }: Credentials) => send<User>('/auth/login', 'POST', { email, password }),
    register: ({ username, email, password, password_confirm }: Registration) =>
      send<User>('/auth/register', 'POST', { username: username.trim(), email, password, password_confirm }),
    rename: (username: string) => send<User>('/users/me', 'PATCH', { username: username.trim() }),
    logout: () => send<void>('/auth/logout', 'POST'),
    apply: (data: Application) => send<Manufacturer>('/manufacturers/apply', 'POST', data),
    myCompany: async (cabinet = false) => {
      try {
        return await send<Manufacturer>(cabinet ? '/manufacturers/me?cabinet=true' : '/manufacturers/me', 'GET')
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null
        throw error
      }
    },
    companies: () => send<Manufacturer[]>('/admin/manufacturers', 'GET'),
    review: (id: string, decision: Decision) =>
      send<Manufacturer>('/admin/manufacturers/' + encodeURIComponent(id) + '/status', 'PATCH', decision),
  }
}
