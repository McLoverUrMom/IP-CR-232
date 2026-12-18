import { Component, useEffect, useRef, type ReactNode } from 'react'
import { profilePath, roleNames, type User } from './auth'
import { currentSection, sectionsFor } from './navigation'
import mark from './mark.svg'
import './shell.scss'

const icons = {
  chart: 'M4 19V9m5 10V4m5 15v-6m5 6V7',
  users: 'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M5 7a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M16 4a3.5 3.5 0 0 1 0 7m1 3q5 1 5 6',
  company: 'M2 21h20M5 20V3h10v17m0-11h5v11M9 7h2m-2 4h2m-2 4h2',
  file: 'M6 3h8l5 5v13H5V3h1m8 0v6h5M9 13h6m-6 4h4',
  box: 'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  code: 'M3 7V3h4m10 0h4v4m0 10v4h-4M7 21H3v-4M7 8v8m4-8v8m2-8v8m4-8v8',
  history: 'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l3 2',
  alert: 'M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3ZM12 9v5m0 3v.2',
  layers: 'M2 7l10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5',
  add: 'M12 5v14M5 12h14',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M5 5l14 14M5 19 19 5',
  scan: 'M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5m5-4 3 3 5-6',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
}

export function Glyph({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[name]} />
  </svg>
}

type Context = { user?: User | null; page: string }

function Sidebar({ user, page }: Context) {
  const sections = sectionsFor(user?.role)
  if (!sections.length) return null
  const title = user?.role === 'ADMIN' ? 'Администрирование' : 'Производитель'
  const current = currentSection(page, user?.role)
  return <nav className="section-links" aria-label={title}>
    <strong>{title}</strong>
    {sections.map(([url, label, icon]) => <a key={url} href={url}
      aria-current={current === url ? 'page' : undefined}><Glyph name={icon} />{label}</a>)}
  </nav>
}

function Header({ user, page }: Context) {
  const drawer = useRef<HTMLDialogElement>(null)
  const office = user?.role === 'ADMIN' ? '/admin/statistics' :
    user?.role === 'MANUFACTURER' ? '/manufacturer' : null
  useEffect(() => {
    const query = matchMedia('(min-width: 1101px)')
    const reset = () => { if (query.matches) drawer.current?.close() }
    query.addEventListener('change', reset)
    return () => query.removeEventListener('change', reset)
  }, [])
  const links = <>
    <a href="/products" aria-current={page === '/products' ? 'page' : undefined}>Каталог</a>
    {page !== '/' && <a href="/verify" aria-current={page === '/verify' ? 'page' : undefined}>Проверить товар</a>}
    {user && <a href="/history/me" aria-current={page === '/history/me' ? 'page' : undefined}>Моя история</a>}
    {office && <a href={office}>{user?.role === 'ADMIN' ? 'Панель администратора' : 'Кабинет'}</a>}
  </>
  const account = user ? <a className="identity" href={profilePath(user.role)} aria-label={'Мой профиль, ' + user.username}>
    <span>{Array.from(user.username)[0]}</span>
    <div><b>{user.username}</b><small>{roleNames[user.role]}</small></div>
  </a> : user === null && <div className="guest">
    <a href="/login">Войти</a><a className="primary" href="/register">Регистрация</a>
  </div>
  return <header className="site-head">
    <div className="head-inner">
      <a className="brand" href="/" aria-label="PAS — на главную"><img src={mark} alt="" />PAS</a>
      <nav aria-label="Основное меню">{links}</nav>
      {account}
      <button className="menu-open" aria-label="Открыть меню" aria-haspopup="dialog"
        onClick={() => drawer.current?.showModal()}><Glyph name="menu" /></button>
    </div>
    <dialog className="drawer" aria-label="Меню" ref={drawer}
      onClick={event => { if (event.target === drawer.current) drawer.current.close() }}>
      <div className="drawer-body">
        <div className="controls"><h2>Меню</h2><button aria-label="Закрыть меню"
          onClick={() => drawer.current?.close()}><Glyph name="close" /></button></div>
        {account}
        <nav aria-label="Основные страницы">{links}</nav>
        <Sidebar user={user} page={page} />
      </div>
    </dialog>
  </header>
}

function Footer({ api }: { api: string }) {
  return <footer className="site-footer">
    <span>PAS · v1.0.0</span>
    <a href={api + '/docs'} target="_blank" rel="noreferrer">Документация API <span aria-hidden="true">↗</span></a>
  </footer>
}

export function Shell({ user, page, children, api }: Context & { children: ReactNode; api: string }) {
  const office = currentSection(page, user?.role) ||
    (user && user.role !== 'BUYER' && page === profilePath(user.role))
  return <>
    <a className="skip" href="#content">К содержанию</a>
    <Header user={user} page={page} />
    <div className={office ? 'workspace with-sidebar' : 'workspace'}>
      {office && <aside><Sidebar user={user} page={page} /></aside>}
      <main id="content" tabIndex={-1}>{children}</main>
    </div>
    <Footer api={api} />
  </>
}

export function ErrorPage({ missing = false }: { missing?: boolean }) {
  return <section className="error-page">
    <strong>{missing ? '404' : 'PAS'}</strong>
    <h1>{missing ? 'Страница не найдена' : 'Не удалось открыть страницу'}</h1>
    <p>{missing ? 'Проверьте адрес или перейдите на главную страницу.' : 'Проверьте соединение и загрузите страницу ещё раз.'}</p>
    <div className="actions">
      {!missing && <button onClick={() => location.reload()}>Повторить</button>}
      <a className={missing ? 'primary' : 'secondary'} href="/">На главную</a>
    </div>
  </section>
}

export class ErrorBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <ErrorPage /> : this.props.children }
}
