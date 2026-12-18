import { useEffect, useState, type FormEvent } from 'react'
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { ApiError, authClient, messageFor, sessionDenied } from './auth'
import { periodError, preset, weekdayTotals, type Period, type Statistics, type StatisticsRoute } from './statistics'
import { results, riskLabels } from './verification'
import { Empty, Loader, Notice } from './ui'
import './dashboard.scss'

type Props = {
  route: StatisticsRoute
  client: ReturnType<typeof authClient>
  onDenied: (user: null, reason: string) => void
}

const resultColors = {
  VALID: '#087451', REPEATED: '#e3b412', SUSPICIOUS: '#da5b09',
  REVOKED: '#a71f37', NOT_FOUND: '#e44545', INVALID_FORMAT: '#69788b',
}
const riskColors = { LOW: '#10936b', MEDIUM: '#e48c25', HIGH: '#bd304e' }
const n = (value: number) => value.toLocaleString('ru-RU')
const shortDay = (date: string) => date.slice(8) + '.' + date.slice(5, 7)
const fullDay = (date: string) => new Date(date).toLocaleDateString('ru-RU', { timeZone: 'UTC' })
const ticks = { fontSize: 12, fill: '#536782' }
const axis = { tick: ticks, axisLine: false, tickLine: false }

function Metric({ id, label, value }: { id: keyof Statistics; label: string; value?: number }) {
  return <div data-metric={id}>
    <span>{label}</span>
    <strong>{value === undefined ? '—' : n(value)}</strong>
  </div>
}

function Charts({ data }: { data: Statistics }) {
  const outcomes = (Object.keys(results) as (keyof typeof results)[]).map(key => ({
    name: results[key].title, value: data.results[key], fill: resultColors[key],
  }))
  const risks = (Object.keys(riskLabels) as (keyof typeof riskLabels)[]).map(key => ({
    name: riskLabels[key], value: data.risks[key], fill: riskColors[key],
  }))
  const weekdays = weekdayTotals(data.daily)
  const assessed = risks.reduce((total, row) => total + row.value, 0)

  return <div className="stat-charts">
    <section data-chart="daily">
      <h2>Динамика проверок</h2>
      <small>По дням, UTC</small>
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={data.daily} margin={{ top: 18, right: 15, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="#e5ecf6" />
          <XAxis {...axis} dataKey="date" tickFormatter={shortDay} minTickGap={28} tickMargin={12} />
          <YAxis {...axis} allowDecimals={false} width={44} />
          <Tooltip labelFormatter={label => fullDay(String(label))} />
          <Line name="Проверки" dataKey="checks" stroke="#225bcc" strokeWidth={2.5}
            dot={data.daily.length <= 14} activeDot={{ r: 5 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
      <details>
        <summary>Данные по дням</summary>
        <div className="daily-table" role="region" tabIndex={0} aria-label="Проверки по дням">
          <table aria-label="Динамика проверок">
            <thead><tr><th scope="col">Дата</th><th scope="col">Проверки</th></tr></thead>
            <tbody>{data.daily.map(day => <tr key={day.date}>
              <td>{fullDay(day.date)}</td><td>{n(day.checks)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </details>
    </section>
    <section data-chart="volume">
      <h2>Проверки по дням недели</h2>
      <small>Сумма за выбранный период</small>
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={weekdays} margin={{ top: 18, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="#e5ecf6" />
          <XAxis {...axis} dataKey="name" interval={0} tickMargin={12} />
          <YAxis {...axis} allowDecimals={false} width={44} />
          <Tooltip cursor={{ fill: '#eaf1ff' }} />
          <Bar dataKey="checks" name="Проверки" maxBarSize={38} fill="#5282e8"
            radius={[5, 5, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      <small>{weekdays.map(day => day.name + ' ' + n(day.checks)).join(' · ')}</small>
    </section>
    <section data-chart="results">
      <h2>Результаты проверок</h2>
      <div className="result-split">
        <div className="donut">
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={outcomes.filter(item => item.value)} dataKey="value" nameKey="name"
                innerRadius="68%" outerRadius="94%" isAnimationActive={false} />
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <strong>{n(data.checks)}</strong>
        </div>
        <ul>{outcomes.map(item => <li key={item.name}>
          <i style={{ backgroundColor: item.fill }} />{item.name}<strong>{n(item.value)}</strong>
        </li>)}</ul>
      </div>
    </section>
    <section data-chart="risks">
      <h2>Уровни риска</h2>
      <small>Проверки с оценкой риска · {n(assessed)}</small>
      {assessed ? <ResponsiveContainer width="100%" height={182}>
        <BarChart data={risks} layout="vertical" margin={{ right: 12, top: 10 }}>
          <XAxis type="number" {...axis} allowDecimals={false} />
          <YAxis type="category" {...axis} width={98} dataKey="name" />
          <Tooltip cursor={{ fill: '#f2f6fc' }} />
          <Bar dataKey="value" name="Проверки" barSize={19} radius={[0, 5, 5, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer> : <p>За этот период риск не оценивался.</p>}
      <small>{risks.map(item => item.name + ' ' + n(item.value)).join(' · ')}</small>
    </section>
  </div>
}

function Report({ data, admin }: { data: Statistics; admin: boolean }) {
  const route = admin ? '/admin' : '/manufacturer'
  const query = '?' + new URLSearchParams({ date_from: data.date_from, date_to: data.date_to })
  return <>
    <div className="controls">
      <h2>Проверки за период</h2>
      <small>{fullDay(data.date_from)} — {fullDay(data.date_to)} · UTC</small>
    </div>
    <div className="stat-metrics period">
      <Metric id="checks" label="Всего проверок" value={data.checks} />
      <Metric id="checked_codes" label="Проверено экземпляров" value={data.checked_codes} />
      <Metric id="repeated" label="Повторные" value={data.repeated} />
      <Metric id="suspicious" label="Подозрительные" value={data.suspicious} />
    </div>
    <div className="actions">
      <a href={route + '/history' + query}>История за период →</a>
      <a href={route + '/suspicious' + query}>Подозрительные проверки →</a>
    </div>
    {data.checks ? <Charts data={data} /> : <Empty>
      <h3>За выбранный период проверок нет</h3><small>Выберите другой интервал, чтобы увидеть графики.</small>
    </Empty>}
    <h2>Текущие показатели</h2>
    <small>Не зависят от выбранного периода</small>
    {admin && <div className="stat-metrics accounts">
      <Metric id="users" label="Пользователи" value={data.users} />
      <Metric id="manufacturers" label="Производители" value={data.manufacturers} />
      <Metric id="pending_applications" label="Заявки на рассмотрении" value={data.pending_applications} />
    </div>}
    <div className="stat-metrics">
      <Metric id="products" label="Товары" value={data.products} />
      <Metric id="batches" label="Партии" value={data.batches} />
      <Metric id="generated_codes" label="Создано кодов" value={data.generated_codes} />
      <Metric id="revoked_codes" label="Отозвано кодов" value={data.revoked_codes} />
    </div>
  </>
}

export default function Dashboard({ client, route, onDenied }: Props) {
  const admin = route === '/admin/statistics'
  const [data, setData] = useState<Statistics>()
  const [dates, setDates] = useState<Period>(() => preset(30))
  const [error, setError] = useState('')
  const [pending, setPending] = useState(true)

  async function load(period?: Period) {
    const issue = period && periodError(period)
    if (issue) return setError(issue)
    setPending(true)
    setError('')
    try {
      const result = await client.statistics(route, new URLSearchParams(period))
      setData(result)
      setDates({ date_from: result.date_from, date_to: result.date_to })
    } catch (cause) {
      if (!admin && cause instanceof ApiError && cause.status === 403) location.replace('/manufacturer/application')
      else if (sessionDenied(cause)) onDenied(null, messageFor(cause))
      else setError(messageFor(cause))
    } finally {
      setPending(false)
    }
  }

  useEffect(() => {
    const session = new BroadcastChannel('pas-session')
    session.onmessage = event => {
      if (event.data === 'logout') onDenied(null, 'Сеанс завершён.')
    }
    load()
    return () => session.close()
  }, [client, route])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    load(dates)
  }

  return <section className="catalog dashboard">
    <div className="controls catalog-links">
      <a href={admin ? '/profile' : '/manufacturer'}>{admin ? '← Мой профиль' : '← Кабинет производителя'}</a>
      <small>{admin ? 'Панель администратора' : 'Кабинет производителя'}</small>
    </div>
    <h1>{admin ? 'Статистика системы' : 'Статистика компании'}</h1>
    <form aria-label="Период отчёта" className="stat-filters" onSubmit={submit}>
      <div className="presets" role="group" aria-label="Период">
        {[1, 7, 30].map(days => {
          const period = preset(days)
          return <button type="button" key={days} disabled={pending} onClick={() => load(period)}
            aria-pressed={period.date_from === data?.date_from && period.date_to === data.date_to}>
            {days === 1 ? 'Сегодня' : days + ' дней'}
          </button>
        })}
      </div>
      <label>С даты (UTC)
        <input type="date" required name="date_from" value={dates.date_from} disabled={pending}
          onChange={event => setDates({ ...dates, date_from: event.target.value })} />
      </label>
      <label>По дату включительно
        <input type="date" required name="date_to" value={dates.date_to} min={dates.date_from} disabled={pending}
          onChange={event => setDates({ ...dates, date_to: event.target.value })} />
      </label>
      <button disabled={pending}>Применить</button>
    </form>
    {error && <Notice>{error}</Notice>}
    {pending ? <Loader>Загружаем статистику…</Loader> : data && <Report data={data} admin={admin} />}
  </section>
}
