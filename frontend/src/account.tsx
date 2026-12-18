import { useState, type FormEvent } from 'react'
import {
  authClient, messageFor, nameError, registrationError, roleNames, sessionDenied, type User,
} from './auth'
import illustration from './perfume.svg'
import { Button, Field, Notice } from './ui'

type Client = ReturnType<typeof authClient>

function NameField({ initial = '' }) {
  return <Field label="Имя" name="username" required autoComplete="nickname" defaultValue={initial}
    placeholder="Ваше имя" hint="От 2 до 60 символов" />
}

type AuthProps = {
  client: Client
  register: boolean
  onLogin: (user: User) => void
}

export function AuthForm({ client, register, onLogin }: AuthProps) {
  const [email, setEmail] = useState('')
  const [created, setCreated] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const signingUp = register && !created

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const credentials = { email: email.trim(), password: String(fields.get('password')) }
    setError('')
    setPending(true)
    try {
      if (signingUp) {
        const data = {
          ...credentials,
          username: String(fields.get('username')),
          password_confirm: String(fields.get('password_confirm')),
        }
        const warning = registrationError(data)
        if (warning) return setError(warning)
        const account = await client.register(data)
        setEmail(account.email)
        history.replaceState(null, '', '/login')
        document.title = 'Вход — PAS'
        setCreated(true)
      } else {
        onLogin(await client.login(credentials))
      }
    } catch (cause) {
      setError(messageFor(cause))
    } finally {
      setPending(false)
    }
  }

  return <section className="account">
    <div className="art">
      <img src={illustration} alt="" />
      <strong>Product Authenticity Scanner</strong>
      <p>Проверка подлинности парфюмерии и косметики</p>
    </div>
    <div className="panel">
      <h1>{signingUp ? 'Регистрация' : 'Вход в PAS'}</h1>
      {created && <Notice tone="success">Аккаунт создан. Введите пароль, чтобы войти.</Notice>}
      {signingUp && <p>Создайте аккаунт покупателя</p>}
      <form method="post" onSubmit={submit} key={String(signingUp)}>
        {signingUp && <NameField />}
        <Field label="Электронная почта" type="email" name="email" autoComplete="username" required maxLength={254}
          placeholder="name@example.com" value={email} onChange={event => setEmail(event.target.value)} />
        <Field label="Пароль" type="password" name="password" required autoFocus={created}
          autoComplete={signingUp ? 'new-password' : 'current-password'} hint={signingUp ? 'От 12 до 128 символов' : undefined} />
        {signingUp && <Field label="Повторите пароль" type="password" name="password_confirm" autoComplete="new-password" required />}
        {error && <Notice>{error}</Notice>}
        <Button loading={pending}>{pending ? 'Отправка…' : signingUp ? 'Зарегистрироваться' : 'Войти'}</Button>
      </form>
      <div className="switch">
        {signingUp ? <>Уже есть аккаунт? <a href="/login">Войти</a></>
          : <>Нет аккаунта? <a href="/register">Зарегистрироваться</a></>}
      </div>
    </div>
  </section>
}

type ProfileProps = {
  client: Client
  user: User
  onChange: (user: User | null, reason?: string) => void
}

export function Profile({ client, user, onChange }: ProfileProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function update(username?: string) {
    setError('')
    setSaved(false)
    setPending(true)
    try {
      if (username === undefined) {
        await client.logout()
        const session = new BroadcastChannel('pas-session')
        session.postMessage('logout')
        session.close()
        onChange(null)
      } else {
        const issue = nameError(username)
        if (issue) return setError(issue)
        onChange(await client.rename(username))
        setSaved(true)
      }
    } catch (cause) {
      if (sessionDenied(cause)) onChange(null, messageFor(cause))
      else setError(messageFor(cause))
    } finally {
      setPending(false)
    }
  }

  return <section className="account profile">
    <div className="art">
      <div className="avatar" aria-hidden="true">{Array.from(user.username)[0]}</div>
      <strong>{user.username}</strong>
      <span>{roleNames[user.role]}</span>
      <a className="primary" href="/verify">Проверить товар</a>
      <a className="secondary" href="/history/me">Моя история</a>
      {user.role === 'ADMIN' ? <a className="secondary" href="/admin/applications">Заявки производителей →</a>
        : user.role === 'MANUFACTURER' ? <a className="secondary" href="/manufacturer">Моя компания →</a>
        : <a className="secondary" href="/manufacturer/application">Заявка производителя →</a>}
    </div>
    <div className="panel">
      <h1>Мой профиль</h1>
      <dl>
        <dt>Электронная почта</dt>
        <dd>{user.email}</dd>
        <dt>Дата регистрации</dt>
        <dd>{new Date(user.created_at).toLocaleDateString('ru-RU', { dateStyle: 'long' })}</dd>
      </dl>
      <form method="post" onInput={() => setSaved(false)} onSubmit={event => {
        event.preventDefault()
        update(String(new FormData(event.currentTarget).get('username')))
      }}>
        <NameField key={user.username} initial={user.username} />
        {error && <Notice>{error}</Notice>}
        {saved && <Notice tone="success">Изменения сохранены.</Notice>}
        <div className="actions">
          <Button disabled={pending}>Сохранить</Button>
          <Button disabled={pending} type="button" variant="secondary" onClick={() => update()}>Выйти</Button>
        </div>
      </form>
    </div>
  </section>
}
