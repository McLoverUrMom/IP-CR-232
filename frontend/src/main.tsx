import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import { getHealth } from './health'
import { apiBase, authClient, messageFor, resolvePage, sessionDenied, type User } from './auth'
import { AuthForm, Profile } from './account'
import { CompanyPage, Reviews } from './companies'
import illustration from './perfume.svg'
import './style.scss'
import { Products } from './catalog'
import { Batches } from './batch-pages'
import { Codes } from './code-pages'
import { VerifyPage } from './verify-page'
import { History } from './history-page'
import { Users } from './users'
import { ErrorBoundary, ErrorPage, Glyph, Shell } from './shell'
import { Loader, Notice } from './ui'

const Dashboard = lazy(() => import('./dashboard'))

const api = apiBase(import.meta.env.VITE_API_URL, location.hostname)
const client = authClient(api)
const titles: Record<string, string> = {
  '/': 'Product Authenticity Scanner',
  '/404': 'Страница не найдена',
  '/login': 'Вход',
  '/register': 'Регистрация',
  '/verify': 'Проверка товара',
  '/history/me': 'Моя история',
  '/manufacturer/history': 'История продукции',
  '/admin/history': 'Общая история',
  '/manufacturer/suspicious': 'Подозрительная активность',
  '/admin/suspicious': 'Подозрительная активность',
  '/admin/codes': 'Экземпляры',
  '/products': 'Каталог продукции',
  '/products/new': 'Новый товар',
  '/batches': 'Производственные партии',
  '/batches/new': 'Новая партия',
  '/codes': 'Экземпляры',
  '/codes/generate': 'Создание PAS-ID',
  '/manufacturer': 'Кабинет производителя',
  '/manufacturer/application': 'Заявка производителя',
  '/admin/manufacturers': 'Производители',
  '/admin/applications': 'Заявки производителей',
  '/admin/users': 'Пользователи',
  '/admin/statistics': 'Статистика системы',
  '/manufacturer/statistics': 'Статистика компании',
}
const labels = { online: 'Подключено', offline: 'Недоступно', unknown: 'Нет данных', pending: 'Проверка…' }
const paths = {
  backend: 'M4 3h16q2 0 2 2v3q0 2-2 2H4q-2 0-2-2V5q0-2 2-2zm0 11h16q2 0 2 2v3q0 2-2 2H4q-2 0-2-2v-3q0-2 2-2zM6 6.5h.2M6 17.5h.2',
  database: 'M4 6a8 3.5 0 1 0 16 0 8 3.5 0 1 0-16 0v12a8 3.5 0 0 0 16 0V6M4 12a8 3.5 0 0 0 16 0',
  refresh: 'M21 10a9 9 0 0 0-15-5L3 8m0-5v5h5m-5 6a9 9 0 0 0 15 5l3-3m0 5v-5h-5',
}

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}

type Snapshot = Awaited<ReturnType<typeof getHealth>> & { time: string }

function Status() {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(7000)])
    getHealth(api, signal).then(result => {
      if (!controller.signal.aborted) {
        setSnapshot({ ...result, time: new Date().toLocaleTimeString('ru-RU') })
      }
    })
    return () => controller.abort()
  }, [revision])

  function refresh() {
    setSnapshot(undefined)
    setRevision(n => n + 1)
  }

  return <section aria-labelledby="status">
    <div className="controls">
      <div>
        <h2 id="status">Состояние системы</h2>
        <small>{snapshot ? 'Последняя проверка в ' + snapshot.time : 'Проверяем подключение…'}</small>
      </div>
      <button onClick={refresh} disabled={!snapshot}><Icon name="refresh" />Обновить</button>
    </div>
    <div className="services" aria-live="polite" aria-busy={!snapshot}>
      {(['backend', 'database'] as const).map(key => {
        const state = snapshot?.[key] ?? 'pending'
        return <article key={key}>
          <span className="icon"><Icon name={key} /></span>
          <div>
            <h3>{key === 'backend' ? 'Backend' : 'Database'}</h3>
            <small>{key === 'backend' ? 'FastAPI' : 'PostgreSQL'}</small>
          </div>
          <span className={state + ' badge'}>{labels[state]}</span>
        </article>
      })}
    </div>
  </section>
}

function Home({ user }: { user: User | null }) {
  return <>
    <section className="hero">
      <div>
        <small>Product Authenticity Scanner</small>
        <h1>Проверьте товар<br/>по <span>PAS‑ID</span></h1>
        <p>Введите код с упаковки парфюмерии или косметики, чтобы узнать его статус и число проверок.</p>
        <div className="actions">
          <a className="primary" href="/verify"><Glyph name="scan" />Проверить товар</a>
          <a className="secondary" href={user ? '/history/me' : '/products'}>
            {user ? 'Мои проверки' : 'Открыть каталог'} <Glyph name="arrow" />
          </a>
        </div>
      </div>
      <img src={illustration} alt="" />
    </section>
    <Status />
  </>
}

function App() {
  const [user, setUser] = useState<User | null>()
  const [notice, setNotice] = useState('')
  const [page, setPage] = useState(location.pathname.replace(/\/+$/, '') || '/')
  const [returnToVerify, setReturnToVerify] = useState(false)

  function navigate(account: User | null, reason = '') {
    const active = account?.status === 'ACTIVE' ? account : null
    const path = location.pathname.replace(/\/+$/, '') || '/'
    const destination = resolvePage(active && returnToVerify ? '/verify' : path, active)
    setReturnToVerify(!active && path === '/verify')
    if (destination !== '/404' && (destination !== location.pathname || destination === '/verify')) history.replaceState(null, '', destination)
    setPage(destination)
    setUser(active)
    setNotice(reason)
    document.title = (titles[destination] ?? (destination.startsWith('/products/') ? 'Товар' : 'Мой профиль')) + ' — PAS'
  }

  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) location.reload()
    }
    window.addEventListener('pageshow', restore)
    client.me().then(account => navigate(account)).catch(error => {
      const publicPage = ['/', '/login', '/register', '/verify'].includes(location.pathname)
        || resolvePage(location.pathname, null).startsWith('/products') || resolvePage(location.pathname, null) === '/404'
      navigate(null, publicPage && sessionDenied(error) ? '' : messageFor(error))
    })
    return () => window.removeEventListener('pageshow', restore)
  }, [])

  return <Shell page={page} user={user} api={api}>
      {notice && <Notice>{notice}</Notice>}
      {page === '/' ? <Home user={user ?? null} />
        : user === undefined ? <Loader>Проверяем сеанс…</Loader>
        : page === '/404' ? <ErrorPage missing />
        : page.startsWith('/products') ? <Products client={client} user={user} page={page} api={api} />
        : !user ? <>
          {returnToVerify && !notice && <Notice tone="info">Войдите, чтобы проверить товар.</Notice>}
          <AuthForm client={client} register={page === '/register'} onLogin={navigate} />
        </>
        : page === '/verify' ? <VerifyPage client={client} api={api} onDenied={navigate} />
        : page === '/history/me' || page === '/manufacturer/history' || page === '/admin/history'
          || page === '/manufacturer/suspicious' || page === '/admin/suspicious'
          ? <History client={client} route={page} onDenied={navigate} />
        : page.startsWith('/codes') || page === '/admin/codes' ? <Codes client={client} user={user} generate={page === '/codes/generate'} onDenied={navigate} />
        : page.startsWith('/batches') ? <Batches client={client} page={page} user={user} onDenied={navigate} />
        : page === '/admin/statistics' || page === '/manufacturer/statistics'
          ? <Suspense fallback={<Loader>Загружаем статистику…</Loader>}>
            <Dashboard client={client} route={page} onDenied={navigate} />
          </Suspense>
        : page === '/admin/users' ? <Users client={client} user={user} onDenied={navigate} />
        : page === '/admin/manufacturers' || page === '/admin/applications'
          ? <Reviews client={client} applications={page === '/admin/applications'} onDenied={navigate} />
        : page === '/manufacturer' || page === '/manufacturer/application'
          ? <CompanyPage client={client} user={user} cabinet={page === '/manufacturer'} onDenied={navigate} />
        : <Profile client={client} user={user} onChange={navigate} />}
  </Shell>
}

createRoot(document.getElementById('root')!).render(<ErrorBoundary><App /></ErrorBoundary>)
