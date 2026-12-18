import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import type { Batch } from './batches'
import { ApiError, authClient, messageFor, sessionDenied } from './auth'
import { generationLimit, validQuantity, validResponse } from './codes'
import { clearDownloads, formats, requestedFormats, showDownloads } from './exports'
import { Button, Field, Notice } from './ui'

const formatInfo = {
  CSV: 'Коды и данные товара',
  PNG: 'Один QR-код или ZIP для нескольких',
  PDF: 'Этикетки для печати',
}

type Props = {
  batch: Batch
  client: ReturnType<typeof authClient>
  onFailure: (error: unknown) => void
}

export function GenerationForm({ client, batch, onFailure }: Props) {
  const [phase, setPhase] = useState<'ready' | 'pending' | 'issued' | 'closed' | 'uncertain' | 'failed'>('ready')
  const [message, setMessage] = useState('')
  const [remaining, setRemaining] = useState(batch.remaining_count)
  const [count, setCount] = useState(0)
  const output = useRef<HTMLOListElement>(null)
  const downloads = useRef<HTMLDivElement>(null)
  const [exporting, setExporting] = useState(false)
  const locked = useRef(false)
  const hidden = useRef(false)
  const limit = generationLimit(remaining)

  function clear() {
    hidden.current = true
    output.current?.replaceChildren()
    if (downloads.current) clearDownloads(downloads.current)
  }

  function hide() {
    clear()
    setPhase('closed')
  }

  useLayoutEffect(() => {
    hidden.current = false
    window.addEventListener('pagehide', hide)
    return () => {
      clear()
      window.removeEventListener('pagehide', hide)
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (locked.current || hidden.current) return
    const form = new FormData(event.currentTarget)
    const quantity = Number(form.get('quantity'))
    const selected = requestedFormats(form)
    if (!validQuantity(quantity, remaining)) {
      setMessage('Введите целое число от 1 до ' + limit + '.')
      return
    }
    locked.current = true
    setExporting(selected.length > 0)
    setPhase('pending')
    setMessage('')
    try {
      const result = await client.generate(batch.id, quantity, selected)
      if (hidden.current || !output.current) return
      if (!validResponse(result, batch.id, quantity)) {
        setPhase('uncertain')
        return
      }
      const rows = document.createDocumentFragment()
      for (const value of result.codes) {
        const row = document.createElement('li')
        const code = document.createElement('code')
        code.textContent = value
        row.append(code)
        rows.append(row)
      }
      output.current.replaceChildren(rows)
      if (downloads.current && !showDownloads(downloads.current, result.files ?? [], selected, quantity)) {
        setMessage('Часть файлов недоступна. Коды уже созданы. Сохраните их до закрытия страницы.')
      }
      setCount(result.quantity)
      setRemaining(result.remaining_count)
      setPhase('issued')
    } catch (cause) {
      if (hidden.current) return
      if (sessionDenied(cause)) return onFailure(cause)
      if (cause instanceof ApiError && cause.status < 500 && cause.status !== 408) {
        setPhase('failed')
        setMessage(messageFor(cause))
      } else setPhase('uncertain')
    }
  }

  return <>
    <h1>{phase === 'issued' ? 'Коды созданы' : 'Создание PAS-ID'}</h1>
    <div className="generation">
      <div className="controls">
        <div>
          <small>Партия {batch.batch_number} · {batch.barcode}</small>
          <h2>{batch.product_name}</h2>
        </div>
        <span className="remaining">Доступно <strong>{remaining}</strong></span>
      </div>
      {phase === 'ready' && !limit && <Notice tone="info">Для этой партии созданы все коды.</Notice>}
      {(phase === 'ready' || phase === 'pending') && limit > 0 && <>
        <Notice tone="warning">PAS-ID показываются один раз. Выберите файлы до выпуска и скачайте их до закрытия или обновления страницы. Восстановить их позже невозможно.</Notice>
        <form onSubmit={submit} method="post" autoComplete="off">
          <fieldset disabled={phase === 'pending'}>
            <legend>Файлы для скачивания</legend>
            <small>Выберите один или несколько форматов. Если ничего не выбрать, будут созданы только PAS-ID.</small>
            <div className="format-options">
              {formats.map(format => <label key={format}>
                <input type="checkbox" name="formats" value={format} />
                <span>{format}<small>{formatInfo[format]}</small></span>
              </label>)}
            </div>
          </fieldset>
          <Field label="Количество кодов" name="quantity" type="number" min="1" max={limit} step="1" defaultValue="1"
            inputMode="numeric" required disabled={phase === 'pending'} hint={'От 1 до ' + limit + ' за один раз'} />
          <Button loading={phase === 'pending'}>{phase === 'pending' ? 'Создаём…' : 'Сгенерировать'}</Button>
          {phase === 'pending' && exporting && <small role="status">Готовим файлы. Не закрывайте страницу. Это может занять до двух минут.</small>}
        </form>
      </>}
      {phase === 'issued' && <div className="controls">
        <div>
          <h3>Создано кодов · {count}</h3>
          <p>{exporting ? 'Скачайте файлы сейчас. После скрытия или ухода со страницы восстановить файлы и PAS-ID невозможно. Скачанные файлы останутся на вашем устройстве. Храните их в безопасном месте.'
            : 'После скрытия восстановить PAS-ID невозможно.'}</p>
        </div>
        <Button onClick={hide}>Скрыть коды</Button>
      </div>}
      <div ref={downloads} className="export-links" hidden={phase !== 'issued' || !exporting} />
      <ol ref={output} hidden={phase !== 'issued'} className="issued-codes" aria-label="Созданные PAS-ID"
        tabIndex={0} translate="no" />
      {phase === 'closed' && <Notice tone="info">Коды скрыты. Повторный просмотр недоступен.</Notice>}
      {message && <Notice>{message}</Notice>}
      {phase === 'uncertain' && <Notice>
        Не удалось получить результат. Коды могли быть созданы. Перед повторной генерацией проверьте остаток партии.
      </Notice>}
      {phase !== 'pending' && <div className="actions">
        <a href={'/batches/' + batch.id}>Проверить остаток</a>
        <a href={'/codes?batch_id=' + batch.id}>Экземпляры</a>
        <a href="/codes/generate">Выбрать другую партию</a>
      </div>}
    </div>
  </>
}
