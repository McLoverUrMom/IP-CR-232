import { useState, type FormEvent } from 'react'
import { ApiError, authClient, messageFor, sessionDenied } from './auth'
import { codeQuery, isUuid, reasonError, uuidPattern, type Instance, type Instances } from './codes'
import { Pages } from './pages'
import { Button, ConfirmDialog, Empty, Field, Notice } from './ui'

type Props = {
  data: Instances
  admin: boolean
  client: ReturnType<typeof authClient>
  onFailure: (cause: unknown) => void
}

type RowProps = Omit<Props, 'data'> & { initial: Instance }

function RegistryRow({ initial, admin, client, onFailure }: RowProps) {
  const [item, setItem] = useState(initial)
  const [mode, setMode] = useState<'idle' | 'editing' | 'pending' | 'conflict'>('idle')
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mode !== 'editing') return
    const form = new FormData(event.currentTarget)
    const reason = String(form.get('reason') ?? '').trim()
    const issue = reasonError(reason)
    if (issue) return setError(issue)
    if (!form.has('confirm')) return setError('Подтвердите отзыв экземпляра.')
    setMode('pending')
    setError('')
    try {
      const update = await client.revoke(item.id, reason)
      if (update.id !== item.id || update.status !== 'REVOKED') throw new Error()
      setItem({ ...item, ...update })
      setMode('idle')
    } catch (cause) {
      if (sessionDenied(cause)) return onFailure(cause)
      if (cause instanceof ApiError && cause.status === 409) {
        setMode('conflict')
        return
      }
      setMode('editing')
      setError(messageFor(cause))
    }
  }

  return <div className="code-row">
    <div>
      {admin ? <small>Партия {item.batch_number}</small> : <a href={'/batches/' + item.batch_id}>Партия {item.batch_number}</a>}
      <h3>{item.product_name}</h3>
      <small>EAN-13 · {item.barcode}</small>
    </div>
    <div>
      <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('ru-RU')}</time>
      <small>UUID экземпляра · {item.id}</small>
    </div>
    {item.status === 'REVOKED' || mode === 'conflict' ? <span className="badge offline">Отозван</span>
      : <div className="code-actions">
        <span className="badge online">Активен</span>
        <Button variant="secondary" aria-haspopup="dialog" onClick={() => setMode('editing')}>Отозвать</Button>
      </div>}
    {item.status === 'REVOKED' && <div className="revocation-info">
      {item.revoked_at && <strong>Отозван · <time dateTime={item.revoked_at}>{new Date(item.revoked_at).toLocaleString('ru-RU')}</time></strong>}
      <p>Причина отзыва · {item.revocation_reason}</p>
    </div>}
    {mode === 'conflict' && <div className="revocation-info">
      <Notice>Этот экземпляр уже отозван.</Notice>
      <Button variant="secondary" onClick={() => location.reload()}>Обновить сведения</Button>
    </div>}
    {(mode === 'editing' || mode === 'pending') && <ConfirmDialog
      title="Отозвать экземпляр?" confirmLabel="Подтвердить отзыв" danger busy={mode === 'pending'} error={error}
      onConfirm={submit} onCancel={() => { setMode('idle'); setError('') }}>
      <p><strong>{item.product_name}</strong> · партия {item.batch_number}</p>
      <p>Будет отозван только экземпляр с UUID {item.id}. История проверок сохранится.</p>
      <label>Причина отзыва
        <textarea name="reason" maxLength={1000} required rows={3} disabled={mode === 'pending'} />
        <small>До 1000 символов. Не указывайте PAS-ID.</small>
      </label>
      <label className="confirm">
        <input type="checkbox" name="confirm" required disabled={mode === 'pending'} />
        Я понимаю, что отзыв необратим, и подтверждаю его.
      </label>
    </ConfirmDialog>}
  </div>
}

export function Registry({ data, admin, client, onFailure }: Props) {
  const query = codeQuery(location.search)
  const batchId = query.get('batch_id')
  const codeId = query.get('code_id')
  const route = admin ? '/admin/codes' : '/codes'
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = String(new FormData(event.currentTarget).get('code_id') ?? '').trim()
    if (!id) location.assign(route)
    else if (isUuid(id)) location.assign(route + '?code_id=' + id)
  }
  return <>
    <div className="controls">
      <h1>Экземпляры · {data.total}</h1>
      {!admin && <a className="primary" href={'/codes/generate' + (batchId ? '?batch_id=' + encodeURIComponent(batchId) : '')}>
        Создать коды
      </a>}
    </div>
    <p>Здесь отображаются сведения об экземплярах. Исходные PAS-ID доступны только в момент создания.</p>
    <form className="registry-filter" method="post" onSubmit={search} autoComplete="off">
      <Field label="UUID экземпляра" name="code_id" pattern={uuidPattern} defaultValue={codeId ?? ''} spellCheck={false}
        placeholder="Внутренний UUID из истории" title="Введите UUID экземпляра из истории проверок." />
      <Button>Найти</Button>
      <a href={route}>Все экземпляры</a>
    </form>
    {batchId && !admin && <div className="actions">
      <a href={'/batches/' + encodeURIComponent(batchId)}>К партии {data.items[0]?.batch_number}</a>
    </div>}
    {!data.items.length && <Empty><h3>{codeId ? 'Экземпляр не найден' : 'Экземпляров пока нет'}</h3></Empty>}
    {data.items.map(item => <RegistryRow key={item.id} initial={item} admin={admin} client={client} onFailure={onFailure} />)}
    <Pages data={data} query={query} />
  </>
}
