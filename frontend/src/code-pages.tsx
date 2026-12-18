import { useEffect, useState } from 'react'
import { ApiError, authClient, messageFor, type User } from './auth'
import { batchQuery, type Batch, type BatchList } from './batches'
import { codeQuery, type Instances } from './codes'
import { GenerationForm } from './generation'
import { Registry } from './registry'
import { Pages } from './pages'
import { Button, Empty, Field, Loader, Notice } from './ui'
import { canOpenCabinet } from './manufacturer'
import './code-pages.scss'

type Props = {
  client: ReturnType<typeof authClient>
  user: User
  generate: boolean
  onDenied: (user: null, reason: string) => void
}

function Picker({ data }: { data: BatchList }) {
  const query = batchQuery(location.search)
  return <>
    <h1>Выберите партию</h1>
    <form className="pick-search" method="get" action="/codes/generate">
      <Field label="Номер партии" name="q" type="search" maxLength={100}
        defaultValue={query.get('q') ?? ''} placeholder="Номер или его часть" />
      <Button>Найти</Button>
    </form>
    {!data.items.length && <Empty>
      <h3>Партии не найдены</h3>
      <a href={query.has('q') ? '/codes/generate' : '/batches/new'}>{query.has('q') ? 'Сбросить поиск' : 'Создать партию'}</a>
    </Empty>}
    {data.items.map(batch => {
      const archived = data.products.some(item => item.id === batch.product_id && item.status === 'ARCHIVED')
      return <div key={batch.id} className="batch-choice">
        <div>
          <small>Партия {batch.batch_number} · {batch.barcode}</small>
          <h3>{batch.product_name}</h3>
        </div>
        <strong>Доступно {batch.remaining_count}</strong>
        {archived || !batch.remaining_count ? <span>{archived ? 'Товар в архиве' : 'Лимит исчерпан'}</span>
          : <a className="primary" href={'/codes/generate?batch_id=' + batch.id}>Выбрать</a>}
      </div>
    })}
    <Pages data={data} query={query} />
  </>
}

export function Codes({ client, generate, user, onDenied }: Props) {
  const admin = user.role === 'ADMIN'
  const batchId = codeQuery(location.search).get('batch_id')
  const [data, setData] = useState<Instances>()
  const [batches, setBatches] = useState<BatchList>()
  const [batch, setBatch] = useState<Batch>()
  const [error, setError] = useState('')

  function failure(cause: unknown) {
    if (cause instanceof ApiError && cause.status === 401) onDenied(null, messageFor(cause))
    else if (cause instanceof ApiError && cause.status === 403 && !admin) location.replace('/manufacturer/application')
    else setError(messageFor(cause))
  }

  useEffect(() => {
    let active = true
    const session = new BroadcastChannel('pas-session')
    session.onmessage = event => {
      if (event.data === 'logout') {
        active = false
        onDenied(null, 'Сеанс завершён.')
      }
    }
    async function check() {
      if (admin) return active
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
      if (!generate) {
        const query = codeQuery(location.search)
        if (!admin) query.set('details', 'true')
        setData(await client.codes(query, admin))
      }
      else if (batchId) setBatch(await client.batch(batchId))
      else setBatches(await client.batches(batchQuery(location.search)))
    }
    const recheck = () => {
      check().catch(cause => {
        if (cause instanceof ApiError && [401, 403].includes(cause.status)) failure(cause)
      })
    }
    load().catch(failure)
    window.addEventListener('focus', recheck)
    return () => {
      active = false
      session.close()
      window.removeEventListener('focus', recheck)
    }
  }, [client, user, generate, batchId, admin])

  return <section className="catalog codes">
    <div className="controls catalog-links">
      {admin ? <a href="/profile">← Мой профиль</a>
        : generate ? <a href="/codes">← Экземпляры</a> : <a href="/manufacturer">← Кабинет производителя</a>}
      {admin ? <a href="/admin/history">Общая история</a> : <a href="/batches">Партии</a>}
    </div>
    {error ? <Notice>{error}</Notice>
      : data ? <Registry data={data} client={client} admin={admin} onFailure={failure} />
      : batches ? <Picker data={batches} />
      : batch ? <GenerationForm client={client} batch={batch} onFailure={failure} />
      : <Loader>Загружаем данные…</Loader>}
  </section>
}
