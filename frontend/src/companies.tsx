import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, authClient, messageFor, sessionDenied, type User } from './auth'
import { Button, ConfirmDialog, Empty, Field, Loader, Notice } from './ui'
import {
  applicationError, canOpenCabinet, readApplication, statuses, validWebsite,
  type Decision, type Manufacturer,
} from './manufacturer'

type Client = ReturnType<typeof authClient>
type Props = { client: Client; onDenied: (user: null, reason: string) => void }

function useRequest(onDenied: Props['onDenied']) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function run(task: () => Promise<void>) {
    setPending(true)
    setError('')
    try {
      await task()
    } catch (cause) {
      if (sessionDenied(cause)) onDenied(null, messageFor(cause))
      else setError(messageFor(cause))
    } finally {
      setPending(false)
    }
  }
  return { pending, error, setError, run }
}

function date(value: string) {
  return new Date(value).toLocaleDateString('ru-RU', { dateStyle: 'long' })
}

function Badge({ status }: Pick<Manufacturer, 'status'>) {
  return <span className={'badge ' + status}>{statuses[status]}</span>
}

function CompanyDetails({ company }: { company: Manufacturer }) {
  const { website } = company
  return <>
    {company.rejection_reason && <div className="reason">
      <strong>Причина отклонения</strong><p>{company.rejection_reason}</p>
    </div>}
    <dl className="facts">
      <div><dt>Страна регистрации</dt><dd>{company.country}</dd></div>
      <div><dt>Веб-сайт</dt><dd>
        {website && validWebsite(website)
          ? <a href={website} rel="noreferrer" target="_blank">{website}</a> : 'Не указан'}
      </dd></div>
      <div className="wide"><dt>Описание</dt><dd>{company.description}</dd></div>
      <div><dt>Контактная информация</dt><dd>{company.contact_info}</dd></div>
      <div><dt>Регистрационные сведения</dt><dd>{company.registration_info}</dd></div>
      {company.verified_at && <div><dt>Дата подтверждения</dt><dd>{date(company.verified_at)}</dd></div>}
    </dl>
  </>
}

function Back() {
  return <a className="back" href="/profile">← Мой профиль</a>
}

export function CompanyPage({ client, user, cabinet, onDenied }: Props & { user: User; cabinet: boolean }) {
  const [company, setCompany] = useState<Manufacturer | null>()
  const { pending, error, setError, run } = useRequest(onDenied)

  useEffect(() => {
    let loading = false
    function load() {
      if (loading) return
      loading = true
      setCompany(undefined)
      run(async () => {
        const current = await client.myCompany(cabinet).catch(cause => {
          if (cabinet && cause instanceof ApiError && cause.status === 403) return null
          throw cause
        })
        if (cabinet && !canOpenCabinet(user.role, current)) {
          location.replace('/manufacturer/application')
          return
        }
        setCompany(current)
      }).finally(() => { loading = false })
    }
    load()
    if (cabinet) window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [cabinet, client, user.role])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = readApplication(new FormData(event.currentTarget))
    const warning = applicationError(data)
    if (warning) return setError(warning)
    run(async () => {
      setCompany(await client.apply(data))
      window.scrollTo(0, 0)
    })
  }

  return <section className="companies">
    <Back />
    <div className="controls">
      <h1>{cabinet ? company ? 'Кабинет производителя' : 'Моя компания' : 'Заявка производителя'}</h1>
      {company !== null && <Button variant="secondary" disabled={pending} onClick={() => location.reload()}>
        Обновить статус
      </Button>}
    </div>
    {company === undefined && !error && <Loader>Загружаем данные компании…</Loader>}
    {company === null && user.role === 'BUYER' && <form className="sheet application" method="post" onSubmit={submit}>
      <p className="wide">Укажите данные компании для проверки администратором. Подать заявку можно один раз.</p>
      <Field label="Название компании" name="company_name" maxLength={160} autoComplete="organization" required />
      <Field label="Страна регистрации" name="country" maxLength={100} autoComplete="country-name" required />
      <label className="wide">Описание<textarea name="description" rows={3} maxLength={2000} required /></label>
      <Field label="Контактная информация" name="contact_info" maxLength={500} required />
      <Field label="Веб-сайт (необязательно)" name="website" type="url" placeholder="https://example.com" />
      <label className="wide">Регистрационные сведения
        <textarea name="registration_info" rows={3} maxLength={2000} required />
      </label>
      <Button loading={pending}>{pending ? 'Отправка…' : 'Отправить заявку'}</Button>
    </form>}
    {company === null && user.role !== 'BUYER' && <Notice>Данные компании не найдены.</Notice>}
    {error && <Notice>{error}</Notice>}
    {company && <div className="sheet">
      <div className="company-title">
        <div><h2>{company.company_name}</h2><small>Заявка от {date(company.created_at)}</small></div>
        <Badge status={company.status} />
      </div>
      {company.status === 'PENDING' && <p>Администратор проверяет данные компании. Обновите статус, чтобы узнать решение.</p>}
      {company.status === 'SUSPENDED' && <p>Администратор приостановил доступ к кабинету производителя.</p>}
      <CompanyDetails company={company} />
      {cabinet ? <div className="actions">
        <a className="primary" href="/products/new">Добавить товар</a>
        <a className="secondary" href="/manufacturer/statistics">Статистика</a>
        <a href={'/products?manufacturer_id=' + company.id}>Мои товары →</a>
        <a className="secondary" href="/batches">Партии</a>
        <a href="/codes">Экземпляры</a>
        <a href="/manufacturer/history">История продукции</a>
        <a href="/manufacturer/suspicious">Подозрительная активность</a>
        <a className="secondary" href="/codes/generate">Создать коды</a>
        <a href="/manufacturer/application">Посмотреть заявку →</a>
      </div>
        : company.status === 'APPROVED' && <a className="primary" href="/manufacturer">Открыть кабинет</a>}
    </div>}
  </section>
}

type ReviewProps = Props & { company: Manufacturer; onChange: (next: Manufacturer) => void }

function Review({ company, client, onDenied, onChange }: ReviewProps) {
  const [mode, setMode] = useState<'approve' | 'reject' | 'suspend' | null>(null)
  const { pending, error, setError, run } = useRequest(onDenied)

  function decide(decision: Decision) {
    run(async () => {
      const updated = await client.review(company.id, decision)
      setMode(null)
      onChange(updated)
    })
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mode === 'approve') return decide({ status: 'APPROVED' })
    if (mode === 'suspend') return decide({ status: 'SUSPENDED' })
    const reason = String(new FormData(event.currentTarget).get('rejection_reason')).trim()
    if (!reason) return setError('Укажите причину отклонения.')
    decide({ status: 'REJECTED', rejection_reason: reason })
  }

  return <details className="sheet">
    <summary>
      <span><strong>{company.company_name}</strong><small>{company.country} · {date(company.created_at)}</small></span>
      <Badge status={company.status} />
    </summary>
    <CompanyDetails company={company} />
    <div className="actions">
      {company.status === 'PENDING' && <>
        <Button aria-haspopup="dialog" onClick={() => setMode('approve')}>Подтвердить</Button>
        <Button variant="secondary" aria-haspopup="dialog" onClick={() => setMode('reject')}>Отклонить</Button>
      </>}
      {company.status === 'APPROVED' && <Button variant="secondary" aria-haspopup="dialog"
        onClick={() => setMode('suspend')}>Приостановить доступ</Button>}
    </div>
    {mode && <ConfirmDialog
      title={mode === 'approve' ? 'Подтвердить заявку?' : mode === 'reject' ? 'Отклонить заявку?' : 'Приостановить доступ?'}
      confirmLabel={mode === 'approve' ? 'Подтвердить заявку' : mode === 'reject' ? 'Отклонить заявку' : 'Приостановить'}
      danger={mode !== 'approve'} busy={pending} error={error} onConfirm={confirm}
      onCancel={() => { setMode(null); setError('') }}>
      <p><strong>{company.company_name}</strong> · {company.country}</p>
      {mode === 'reject' ? <label>Причина отклонения
        <textarea name="rejection_reason" rows={3} maxLength={1000} required disabled={pending} />
        <small>Эту причину увидит заявитель.</small>
      </label> : <p>{mode === 'approve'
        ? 'Заявитель получит доступ к кабинету производителя и сможет управлять продукцией компании.'
        : 'Компания потеряет доступ к кабинету производителя. Сведения о заявке останутся доступны.'}</p>}
    </ConfirmDialog>}
  </details>
}

export function Reviews({ client, onDenied, applications }: Props & { applications: boolean }) {
  const [companies, setCompanies] = useState<Manufacturer[]>([])
  const [filter, setFilter] = useState(applications ? 'PENDING' : '')
  const [notice, setNotice] = useState('')
  const { pending, error, run } = useRequest(onDenied)
  const options = applications ? ['PENDING', 'REJECTED'] as const : ['APPROVED', 'SUSPENDED'] as const
  const scoped = companies.filter(item => options.some(status => status === item.status))
  const visible = scoped.filter(item => !filter || item.status === filter)

  function refresh() {
    setNotice('')
    run(async () => setCompanies(await client.companies()))
  }
  useEffect(refresh, [])

  function update(next: Manufacturer) {
    setCompanies(current => current.map(item => item.id === next.id ? next : item))
    setNotice('«' + next.company_name + '» — ' + statuses[next.status].toLowerCase() + '.')
  }

  return <section className="companies">
    <Back />
    <div className="controls">
      <h1>{applications ? 'Заявки производителей' : 'Производители'}</h1>
      <Button variant="secondary" onClick={refresh} disabled={pending}>Обновить список</Button>
    </div>
    <a href={applications ? '/admin/manufacturers' : '/admin/applications'}>
      {applications ? 'Список производителей →' : 'Заявки производителей →'}
    </a>
    <div className="controls filters">
      <label>Статус
        <select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">{applications ? 'Все заявки' : 'Все производители'}</option>
          {options.map(key => <option key={key} value={key}>{statuses[key]}</option>)}
        </select>
      </label>
      <small>Показано {visible.length} из {scoped.length}</small>
    </div>
    {error && <Notice>{error}</Notice>}
    {notice && <Notice tone="success">{notice}</Notice>}
    {pending ? <Loader>{applications ? 'Загружаем заявки…' : 'Загружаем производителей…'}</Loader> : visible.map(company =>
      <Review key={company.id} {...{ company, client, onDenied }} onChange={update} />)}
    {!pending && !error && !visible.length && <Empty>
      {filter ? 'Записей с таким статусом нет.' : applications ? 'Заявок пока нет.' : 'Производителей пока нет.'}
    </Empty>}
  </section>
}
