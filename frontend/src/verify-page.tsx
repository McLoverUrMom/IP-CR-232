import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, authClient, sessionDenied } from './auth'
import { validBarcode, type Product } from './products'
import { readVerification, results, riskLabels, verificationError, type Verification } from './verification'
import { Button, Loader, Notice } from './ui'
import './verify-page.scss'

type Props = {
  client: ReturnType<typeof authClient>
  api: string
  onDenied: (user: null, reason: string) => void
}

type Outcome = Verification | { result: 'EAN'; product: Product }

function ProductSummary({ api, product }: { api: string; product: Product }) {
  return <div className="verified-product">
    <img src={new URL(product.image_url, api).href} alt={product.name} />
    <div>
      <small>{product.brand}</small>
      <h3>{product.name}</h3>
      <dl>
        <dt>Производитель</dt><dd>{product.manufacturer_name}</dd>
        <dt>Категория</dt><dd>{product.category}</dd>
        <dt>EAN-13</dt><dd>{product.barcode}</dd>
      </dl>
      <a href={'/products/' + product.id}>Карточка товара →</a>
    </div>
  </div>
}

function Result({ data, api }: { data: Outcome; api: string }) {
  if (data.result === 'EAN') return <div className="outcome" data-result="EAN">
    <h2>Товар из каталога</h2>
    <p>Поиск по EAN-13 не подтверждает подлинность экземпляра. Для проверки введите его PAS-ID.</p>
    <ProductSummary product={data.product} api={api} />
  </div>

  const copy = results[data.result]
  return <div className="outcome" data-result={data.result} data-risk={data.risk_level}>
    <div className="verdict">
      <span aria-hidden="true">{data.result === 'VALID' ? '✓' : data.result === 'REPEATED' ? '↻' : '!'}</span>
      <h2>{copy.title}</h2>
    </div>
    {data.risk_level && <div className="risk-summary">
      <strong className="risk-level">{riskLabels[data.risk_level]}</strong>
      {data.risk_reason && <span className="risk-reason">{data.risk_reason}</span>}
    </div>}
    <p>{copy.details}</p>
    {data.code_status && <>
      <div className="controls verification-total">
        <span>Статус кода</span><strong>{data.code_status === 'ACTIVE' ? 'Активен' : 'Отозван'}</strong>
      </div>
      <div className="controls verification-total">
        <span>Проверок экземпляра</span><strong className="verification-count">{data.verification_count}</strong>
      </div>
    </>}
    {data.product && <ProductSummary product={data.product} api={api} />}
  </div>
}

export function VerifyPage({ api, client, onDenied }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const locked = useRef(false)
  const [pending, setPending] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>()
  const [error, setError] = useState('')

  useEffect(() => {
    const field = input.current!
    const reset = () => { field.value = '' }
    const session = new BroadcastChannel('pas-session')
    session.onmessage = event => {
      if (event.data === 'logout') onDenied(null, 'Сеанс завершён.')
    }
    window.addEventListener('pagehide', reset)
    return () => {
      reset()
      session.close()
      window.removeEventListener('pagehide', reset)
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (locked.current || !input.current) return
    const button = (event.nativeEvent as SubmitEvent).submitter
    const method = button instanceof HTMLButtonElement && button.value === 'SIMULATED' ? 'SIMULATED' : 'MANUAL'
    const value = input.current.value
    input.current.value = ''
    setOutcome(undefined)
    setError('')
    if (!value.trim()) return setError('Введите PAS-ID или штрихкод EAN-13.')
    locked.current = true
    setPending(true)
    const barcode = validBarcode(value.trim())
    try {
      if (barcode) {
        const product = await client.barcode(value.trim())
        setOutcome({ result: 'EAN', product })
      } else {
        setOutcome(readVerification(await client.verify(value, method)))
      }
    } catch (cause) {
      if (sessionDenied(cause)) onDenied(null, 'Доступ к проверке ограничен. Войдите в аккаунт.')
      else setError(verificationError(cause instanceof ApiError ? cause.status : undefined, barcode))
    } finally {
      setPending(false)
      locked.current = false
    }
  }

  return <section className="verify">
    <div className="controls catalog-links">
      <a href="/">← Главная</a>
      <a href="/history/me">Моя история</a>
      <a href="/profile">Мой профиль</a>
    </div>
    <h1>Проверка товара</h1>
    <div className="verify-grid">
      <form aria-busy={pending} onSubmit={submit} method="post" autoComplete="off">
        <label htmlFor="code">PAS-ID или EAN-13</label>
        <input ref={input} id="code" name="code" required maxLength={256} disabled={pending} spellCheck={false}
          autoCapitalize="off" autoCorrect="off" autoComplete="off" placeholder="Введите или вставьте код"
          aria-describedby="code-help" onInput={() => { setError(''); setOutcome(undefined) }} />
        <small id="code-help">PAS-ID находится под защитным слоем упаковки. Штрихкод EAN-13 откроет только сведения из каталога.</small>
        <Button type="submit" value="MANUAL" disabled={pending}>Проверить</Button>
        <Button type="submit" value="SIMULATED" variant="secondary" aria-describedby="simulation" disabled={pending}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round">
            <path d="M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M2 12h20" />
          </svg>
          Имитировать сканирование
        </Button>
        <small id="simulation">Имитация отправляет введённый код на ту же проверку без использования камеры.</small>
      </form>
      <section className="verify-result" aria-live="polite" aria-atomic="true" aria-label="Результат проверки">
        {pending ? <Loader>Получаем результат…</Loader>
          : error ? <Notice>{error}</Notice>
          : outcome ? <Result api={api} data={outcome} />
          : <div className="verify-intro">
            <svg aria-hidden="true" width="84" height="84" viewBox="0 0 84 84" fill="none">
              <circle cx="42" cy="42" r="42" fill="#dce9ff"/>
              <path d="m42 15 23 10v14q0 18-23 31-23-13-23-31V25z" fill="white" stroke="#77a3f9" strokeWidth="2"/>
              <circle cx="41" cy="38" r="10" stroke="#2058cb" strokeWidth="3"/>
              <path d="m48 46 8 8" stroke="#2058cb" strokeWidth="4" strokeLinecap="round"/>
            </svg>
            <h2>Что показывает проверка</h2>
            <p>Система проверяет регистрацию и статус кода. Даже действительный PAS-ID не гарантирует физическую подлинность товара.</p>
          </div>}
      </section>
    </div>
  </section>
}
