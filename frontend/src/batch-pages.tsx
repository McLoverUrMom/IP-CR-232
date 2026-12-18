import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, authClient, messageFor, sessionDenied, type User } from './auth'
import { batchFields, batchQuery, type Batch, type BatchList } from './batches'
import { Button, Empty, Field, Loader, Notice } from './ui'
import { Pages } from './pages'
import { canOpenCabinet } from './manufacturer'
import './batch-pages.scss'

type Props = {
  client: ReturnType<typeof authClient>
  user: User
  page: string
  onDenied: (user: null, reason: string) => void
}

function date(value: string) {
  return new Date(value).toLocaleDateString('ru-RU', value.length === 10 ? { timeZone: 'UTC' } : {})
}

function Usage({ batch }: { batch: Batch }) {
  return <div className="usage">
    <div className="controls">
      <span>Создано кодов</span>
      <strong>{batch.generated_count} из {batch.quantity}</strong>
    </div>
    <progress value={batch.generated_count} max={batch.quantity} aria-label="Создано кодов" aria-valuetext={`${batch.generated_count} из ${batch.quantity}`} />
    <div className="controls"><span>Доступно</span><strong>{batch.remaining_count}</strong></div>
  </div>
}

function List({ data }: { data: BatchList }) {
  const query = batchQuery(location.search)
  const selected = query.get('product_id') ?? ''
  const preset = data.products.some(item => item.id === selected && item.status === 'ACTIVE')
  return <>
    <div className="controls">
      <h1>Производственные партии</h1>
      <a className="primary" href={'/batches/new' + (preset ? '?product_id=' + selected : '')}>Создать партию</a>
    </div>
    <form className="batch-filter" action="/batches" method="get">
      <label>Номер партии
        <input type="search" name="q" maxLength={100} placeholder="Номер или его часть" defaultValue={query.get('q') ?? ''} />
      </label>
      <label>Товар
        <select name="product_id" defaultValue={selected}>
          <option value="">Все товары</option>
          {data.products.map(item => <option key={item.id} value={item.id}>
            {item.name} · {item.barcode}{item.status === 'ARCHIVED' && ' (в архиве)'}
          </option>)}
        </select>
      </label>
      <button>Найти</button>
      <a href="/batches">Сбросить</a>
    </form>
    <div className="controls">
      <h2>Партии · {data.total}</h2>
    </div>
    {!data.items.length && <Empty>
      <h3>{selected || query.has('q') ? 'Подходящих партий не найдено' : 'Партий пока нет'}</h3>
      {location.search && <a href="/batches">Показать все партии</a>}
    </Empty>}
    <div className="batch-list">
      {data.items.map(batch => <a className="batch-row" key={batch.id} href={'/batches/' + batch.id + location.search}>
        <div>
          <h3>{batch.batch_number}</h3>
          <span>{batch.product_name}</span>
          <small>EAN-13 · {batch.barcode}</small>
        </div>
        <div>
          <small>Дата производства</small>
          <span>{date(batch.production_date)}</span>
        </div>
        <Usage batch={batch} />
      </a>)}
    </div>
    <Pages data={data} query={query} />
  </>
}

function Card({ batch }: { batch: Batch }) {
  return <>
    <div className="controls">
      <h1>Партия {batch.batch_number}</h1>
      <a className="primary" href={'/batches/' + batch.id + '/edit'}>Редактировать</a>
    </div>
    <div className="batch-card">
      <div>
        <small>Товар</small>
        <a href={'/products/' + batch.product_id}>{batch.product_name} →</a>
        <dl>
          <dt>Штрихкод EAN-13</dt><dd>{batch.barcode}</dd>
          <dt>Количество экземпляров</dt><dd>{batch.quantity}</dd>
          <dt>Дата производства</dt><dd>{date(batch.production_date)}</dd>
          <dt>Срок годности</dt><dd>{batch.expiration_date ? date(batch.expiration_date) : 'Не указан'}</dd>
          <dt>Дата создания</dt><dd>{date(batch.created_at)}</dd>
        </dl>
      </div>
      <div>
        <Usage batch={batch} />
        <div className="actions batch-actions">
          <a href={'/codes?batch_id=' + batch.id}>Экземпляры</a>
          {batch.remaining_count > 0 && <a className="primary" href={'/codes/generate?batch_id=' + batch.id}>Создать коды</a>}
        </div>
      </div>
    </div>
  </>
}

type EditorProps = Pick<Props, 'client'> & {
  batch?: Batch
  products?: BatchList['products']
  onFailure: (error: unknown) => void
}

function Editor({ client, batch, products, onFailure }: EditorProps) {
  const [pending, setPending] = useState(false)
  const [issue, setIssue] = useState('')
  const available = products?.filter(item => item.status === 'ACTIVE') ?? []
  const selected = new URLSearchParams(location.search).get('product_id')
  const preset = available.find(item => item.id === selected)?.id

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const fields = batchFields(form, batch?.generated_count ?? 0)
    if (typeof fields === 'string') return setIssue(fields)
    setIssue('')
    setPending(true)
    try {
      const result = batch ? await client.updateBatch(batch.id, fields)
        : await client.createBatch(String(form.get('product_id')), fields)
      location.replace('/batches/' + result.id)
    } catch (cause) {
      if (sessionDenied(cause)) onFailure(cause)
      else setIssue(messageFor(cause))
      setPending(false)
    }
  }

  if (!batch && !available.length) return <Empty>
    <h2>Для новой партии нужен активный товар</h2>
    <a className="primary" href="/products/new">Добавить товар</a>
  </Empty>

  return <>
    <h1>{batch ? 'Редактирование партии' : 'Новая партия'}</h1>
    <form aria-busy={pending} className="product-form" method="post" onSubmit={save}>
      {batch ? <div className="full">
        <small>Товар · {batch.barcode}</small><h3>{batch.product_name}</h3>
      </div> : <label className="full">Товар
        <select name="product_id" required defaultValue={preset ?? ''}>
          <option value="" disabled>Выберите товар</option>
          {available.map(item => <option key={item.id} value={item.id}>{item.name} · {item.barcode}</option>)}
        </select>
      </label>}
      <Field label="Номер партии" name="batch_number" maxLength={100} required
        defaultValue={batch?.batch_number} hint="Уникальный для этого товара" />
      <label>Количество экземпляров
        <input type="number" inputMode="numeric" name="quantity" min={Math.max(1, batch?.generated_count ?? 0)}
          step={1} max={2147483647} required defaultValue={batch?.quantity} />
        {batch && <small>Уже создано кодов — {batch.generated_count}</small>}
      </label>
      <label>Дата производства
        <input type="date" name="production_date" required defaultValue={batch?.production_date} />
      </label>
      <label>Срок годности
        <input type="date" name="expiration_date" defaultValue={batch?.expiration_date ?? ''} />
        <small>Необязательно</small>
      </label>
      {issue && <div className="full"><Notice>{issue}</Notice></div>}
      <div className="actions full">
        <Button loading={pending}>{pending ? 'Сохраняем…' : batch ? 'Сохранить' : 'Создать партию'}</Button>
        <a href={batch ? '/batches/' + batch.id : '/batches'}>Отмена</a>
      </div>
    </form>
  </>
}

export function Batches({ client, page, user, onDenied }: Props) {
  const [error, setError] = useState('')
  const [batch, setBatch] = useState<Batch>()
  const [data, setData] = useState<BatchList>()
  const listing = page === '/batches'
  const creating = page === '/batches/new'
  const editing = page.endsWith('/edit')

  function failure(cause: unknown) {
    if (cause instanceof ApiError && cause.status === 401) onDenied(null, messageFor(cause))
    else if (cause instanceof ApiError && cause.status === 403) location.replace('/manufacturer/application')
    else setError(messageFor(cause))
  }

  useEffect(() => {
    let active = true
    async function check() {
      const company = await client.myCompany(true)
      if (!active) return false
      if (!canOpenCabinet(user.role, company) || company?.user_id !== user.id) {
        location.replace('/manufacturer/application')
        return false
      }
      return true
    }
    async function load() {
      if (!await check()) return
      if (listing || creating) {
        setData(await client.batches(batchQuery(listing ? location.search : '')))
      } else {
        const item = await client.batch(page.split('/')[2])
        document.title = 'Партия ' + item.batch_number + ' — PAS'
        setBatch(item)
      }
    }
    const recheck = () => { check().catch(failure) }
    load().catch(failure)
    window.addEventListener('focus', recheck)
    return () => {
      active = false
      window.removeEventListener('focus', recheck)
    }
  }, [client, page, user, creating, listing])

  return <section className="catalog batches">
    <div className="controls catalog-links">
      {listing ? <a href="/manufacturer">← Кабинет производителя</a> : <a href={'/batches' + location.search}>← Партии</a>}
      <a href="/profile">Мой профиль</a>
    </div>
    {error ? <Notice>{error}</Notice>
      : data && listing ? <List data={data} />
      : (data && creating) || (batch && editing)
        ? <Editor client={client} products={data?.products} batch={batch} onFailure={failure} />
      : batch ? <Card batch={batch} /> : <Loader>Загружаем данные…</Loader>}
  </section>
}
