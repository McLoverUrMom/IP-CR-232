import { useEffect, useState } from 'react'
import { ApiError, authClient, messageFor, sessionDenied } from './auth'
import { historyQuery, registryPath, type HistoryEntry, type HistoryPage, type HistoryRoute } from './history'
import { Pages } from './pages'
import { results, riskLabels } from './verification'
import { Empty, Loader, Notice } from './ui'
import './history-page.scss'

type Props = {
  client: ReturnType<typeof authClient>
  route: HistoryRoute
  onDenied: (user: null, reason: string) => void
}

const headings = {
  '/history/me': 'Моя история',
  '/admin/history': 'Общая история',
  '/manufacturer/history': 'История продукции',
  '/manufacturer/suspicious': 'Подозрительная активность',
  '/admin/suspicious': 'Подозрительная активность',
}

function Event({ entry, route }: { entry: HistoryEntry; route: HistoryRoute }) {
  const manage = registryPath(route, entry.code_id)
  return <li className="history-row" data-result={entry.result} data-risk={entry.risk_level}>
    <div>
      <time dateTime={entry.checked_at}>
        {new Date(entry.checked_at).toLocaleString('ru-RU', { timeZone: 'UTC' })} UTC
      </time>
      <span className="event-label">{results[entry.result].title}</span>
      {entry.risk_level && <strong className="risk-level">{riskLabels[entry.risk_level]}</strong>}
      {entry.risk_reason && <small className="risk-reason">{entry.risk_reason}</small>}
      <small>{entry.input_method === 'SIMULATED' ? 'Имитация сканирования' : 'Ручной ввод'}</small>
    </div>
    <div>
      {entry.product_id ? <>
        <a href={'/products/' + entry.product_id}>{entry.product_name}</a>
        <small>EAN-13 · {entry.barcode}</small>
        <small>Партия {entry.batch_number}</small>
      </> : <small>Товар не определён</small>}
      {route.startsWith('/admin/') && entry.user_id && <small>Аккаунт · {entry.user_id}</small>}
    </div>
    <div>
      <small>Статус кода сейчас</small>
      <strong data-status={entry.code_status}>{entry.code_status === 'ACTIVE' ? 'Активен' : entry.code_status === 'REVOKED' ? 'Отозван' : 'Нет данных'}</strong>
      <span>Всего проверок · <strong className="verification-count">{entry.verification_count}</strong></span>
      {manage && <a href={manage}>Управлять экземпляром</a>}
    </div>
  </li>
}

export function History({ client, route, onDenied }: Props) {
  const [data, setData] = useState<HistoryPage>()
  const [error, setError] = useState('')
  const query = historyQuery(location.search, route)
  const [from, setFrom] = useState(query.get('date_from') ?? '')
  const manufacturer = route.startsWith('/manufacturer/')
  const suspicious = route.endsWith('/suspicious')
  const personal = route === '/history/me'

  useEffect(() => {
    let active = true
    const session = new BroadcastChannel('pas-session')
    session.onmessage = event => {
      if (event.data === 'logout') onDenied(null, 'Сеанс завершён.')
    }
    async function load() {
      try {
        const page = await client.history(route, historyQuery(location.search, route))
        if (active) {
          setData(page)
          setError('')
        }
      } catch (cause) {
        if (!active) return
        if (manufacturer && cause instanceof ApiError && cause.status === 403) location.replace('/manufacturer/application')
        else if (sessionDenied(cause)) onDenied(null, messageFor(cause))
        else setError(messageFor(cause))
      }
    }
    load()
    window.addEventListener('focus', load)
    return () => {
      active = false
      session.close()
      window.removeEventListener('focus', load)
    }
  }, [client, manufacturer, route])

  return <section className="catalog history">
    <div className="controls catalog-links">
      {manufacturer ? <a href="/manufacturer">← Кабинет производителя</a> : <a href="/profile">← Мой профиль</a>}
      {!personal && (suspicious
        ? <a href={manufacturer ? '/manufacturer/history' : '/admin/history'}>Все проверки</a>
        : <a href={manufacturer ? '/manufacturer/suspicious' : '/admin/suspicious'}>Подозрительная активность</a>)}
      {personal ? <a href="/verify">Проверить товар</a> : <a href={manufacturer ? '/codes' : '/admin/codes'}>Экземпляры</a>}
    </div>
    <h1>{headings[route]}</h1>
    {suspicious && <p>Здесь собраны проверки со средним и высоким риском. Предупреждение не доказывает подделку и не отзывает код автоматически.</p>}
    <p>Результат и уровень риска относятся к моменту проверки. Статус кода и общее число проверок показаны на сегодня.</p>
    <form aria-label="Фильтры проверок" className="history-filters" method="get" action={route}>
      <label>С даты (UTC)
        <input type="date" name="date_from" value={from} onChange={event => setFrom(event.target.value)} />
      </label>
      <label>По дату включительно (UTC)
        <input type="date" name="date_to" min={from} defaultValue={query.get('date_to') ?? ''} />
      </label>
      {suspicious ? <label>Уровень риска
        <select name="risk_level" defaultValue={query.get('risk_level') ?? ''}>
          <option value="">Все уровни</option>
          <option value="MEDIUM">{riskLabels.MEDIUM}</option>
          <option value="HIGH">{riskLabels.HIGH}</option>
        </select>
      </label> : <label>Результат
        <select name="result" defaultValue={query.get('result') ?? ''}>
          <option value="">Все результаты</option>
          {Object.entries(results).map(([value, copy]) => <option key={value} value={value}>{copy.title}</option>)}
        </select>
      </label>}
      <button>Применить</button>
      <a href={route}>Сбросить</a>
    </form>
    {error ? <Notice>{error}</Notice> : !data ? <Loader>Загружаем историю…</Loader> : <>
      <h2>Проверки · {data.total}</h2>
      {data.items.length ? <ol aria-label="Результаты проверок">
        {data.items.map(entry => <Event entry={entry} route={route} key={entry.id} />)}
      </ol> : <Empty>{location.search ? 'По этим условиям проверок нет.' : 'Проверок пока нет.'}</Empty>}
      <Pages data={data} query={query} />
    </>}
  </section>
}
