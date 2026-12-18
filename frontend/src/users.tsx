import { useEffect, useState } from 'react'
import { authClient, messageFor, roleNames, sessionDenied, type User } from './auth'
import { Pages } from './pages'
import { Button, ConfirmDialog, Empty, Loader, Notice } from './ui'
import './users.scss'

type Client = ReturnType<typeof authClient>
type Props = {
  client: Client
  user: User
  onDenied: (user: null, reason: string) => void
}
const statuses = { ACTIVE: 'Активен', BLOCKED: 'Заблокирован' }

function filters() {
  const raw = new URLSearchParams(location.search)
  const query = new URLSearchParams()
  for (const key of ['role', 'status', 'page', 'page_size']) {
    const value = raw.get(key)
    if (value) query.set(key, value)
  }
  return query
}

export function Users({ client, user, onDenied }: Props) {
  const [data, setData] = useState<Awaited<ReturnType<Client['users']>>>()
  const [target, setTarget] = useState<User>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const query = filters()

  function failure(cause: unknown) {
    if (sessionDenied(cause)) onDenied(null, messageFor(cause))
    else setError(messageFor(cause))
  }

  useEffect(() => {
    let active = true
    const channel = new BroadcastChannel('pas-session')
    channel.onmessage = event => {
      if (event.data === 'logout') onDenied(null, 'Сеанс завершён.')
    }
    client.users(filters()).then(page => {
      if (!active) return
      if (!page.items.length && page.page > 1) {
        const params = filters()
        params.set('page', String(Math.max(1, Math.ceil(page.total / page.page_size))))
        location.replace('?' + params)
      } else setData(page)
    }).catch(cause => { if (active) failure(cause) })
    return () => { active = false; channel.close() }
  }, [client, revision])

  async function confirm(account: User) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const updated = await client.setUserStatus(account.id, account.status === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE')
      if (updated.id === user.id && updated.status === 'BLOCKED') {
        onDenied(null, 'Ваш аккаунт заблокирован.')
        return
      }
      setNotice(updated.email + ' · ' + statuses[updated.status])
      setTarget(undefined)
      setData(undefined)
      setRevision(value => value + 1)
    } catch (cause) {
      failure(cause)
    } finally {
      setBusy(false)
    }
  }

  return <section className="catalog user-admin">
    <div className="controls catalog-links">
      <a href="/admin/statistics">← Статистика</a>
      <a href="/admin/manufacturers">Производители</a>
    </div>
    <h1>Пользователи</h1>
    <form className="user-filters" method="get">
      <label>Роль<select name="role" defaultValue={query.get('role') ?? ''}>
        <option value="">Все роли</option>
        {Object.entries(roleNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Статус<select name="status" defaultValue={query.get('status') ?? ''}>
        <option value="">Все статусы</option>
        {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <Button>Применить</Button><a href="/admin/users">Сбросить</a>
    </form>
    {notice && <Notice tone="success">{notice}</Notice>}
    {error && !target && <Notice>{error}</Notice>}
    {!data ? !error && <Loader>Загружаем пользователей…</Loader> : <>
      <h2 id="users-count">Аккаунты · {data.total}</h2>
      {!data.items.length ? <Empty>По этим условиям пользователей нет.</Empty> :
        <table className="user-table" aria-labelledby="users-count">
          <thead><tr>
            <th scope="col">Пользователь</th><th scope="col">Роль</th>
            <th scope="col">Статус</th><th scope="col">Действие</th>
          </tr></thead>
          <tbody>
            {data.items.map(account => {
              const block = account.status === 'ACTIVE'
              return <tr className="user-row" key={account.id} data-status={account.status}>
                <th scope="row"><strong>{account.username}{account.id === user.id && ' (вы)'}</strong>
                  <small>{account.email}</small><small>UUID · {account.id}</small>
                </th>
                <td>{roleNames[account.role]}<small>С {new Date(account.created_at).toLocaleDateString('ru-RU')}</small></td>
                <td><span className={'badge ' + (block ? 'online' : 'offline')}>{statuses[account.status]}</span></td>
                <td><Button variant="secondary" aria-haspopup="dialog"
                  onClick={() => { setTarget(account); setError(''); setNotice('') }}>
                  {block ? 'Заблокировать' : 'Разблокировать'}
                </Button></td>
              </tr>
            })}
          </tbody>
        </table>}
      <Pages data={data} query={query} />
    </>}
    {target && <ConfirmDialog
      title={target.status === 'ACTIVE' ? 'Заблокировать аккаунт?' : 'Разблокировать аккаунт?'}
      confirmLabel="Подтвердить" danger={target.status === 'ACTIVE'} busy={busy} error={error}
      onCancel={() => { setTarget(undefined); setError('') }} onConfirm={() => confirm(target)}>
      <p><strong>{target.username}</strong> · {target.email}</p>
      <p>{target.status === 'ACTIVE' ? 'Все сеансы этого пользователя завершатся. Вход будет закрыт до разблокировки.'
        : 'Пользователь сможет войти заново. Прежние сеансы останутся закрытыми.'}</p>
    </ConfirmDialog>}
  </section>
}
