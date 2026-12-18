import {
  useId, useLayoutEffect, useRef,
  type ButtonHTMLAttributes, type FormEvent, type InputHTMLAttributes, type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import './ui.scss'

type Content = { children: ReactNode }

export function Loader({ children }: Content) {
  return <div className="ui-loader" role="status">
    <span className="ui-spinner" aria-hidden="true" />{children}
  </div>
}

export function Notice({ children, tone = 'error' }: Content & { tone?: 'error' | 'success' | 'warning' | 'info' }) {
  const paths = {
    success: 'M7 12l3 3 7-7',
    error: 'M9 9l6 6m0-6-6 6',
    warning: 'M12 7v6m0 3v.1',
    info: 'M12 11v5m0-9v.1',
  }
  return <div className={'ui-notice ' + tone} role={tone === 'error' ? 'alert' : 'status'}>
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d={paths[tone]} />
    </svg>
    <div>{children}</div>
  </div>
}

export function Empty({ children }: Content) {
  return <div className="ui-empty">
    <svg aria-hidden="true" width="38" height="38" viewBox="0 0 40 40" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M5 23 11 9h18l6 14v8H5z" fill="#edf3ff"/>
      <path d="M5 23h10q5 9 10 0h10M16 15h8"/>
    </svg>
    {children}
  </div>
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger'
  loading?: boolean
}

export function Button({ variant = 'primary', loading = false, className = '', disabled, children, ...props }: ButtonProps) {
  return <button {...props} className={['ui-button', variant === 'primary' ? '' : variant, className].join(' ').trim()}
    aria-busy={loading || undefined} disabled={disabled || loading}>
    {loading && <span className="ui-spinner" aria-hidden="true" />}
    {children}
  </button>
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  hint?: string
}

export function Field({ label, hint, id, ...props }: FieldProps) {
  const unique = useId()
  const inputId = id ?? unique
  return <label className="ui-field" htmlFor={inputId}>
    <span>{label}</span>
    <input {...props} id={inputId} aria-describedby={hint ? inputId + '-hint' : props['aria-describedby']} />
    {hint && <small id={inputId + '-hint'}>{hint}</small>}
  </label>
}

type ConfirmProps = Content & {
  title: string
  confirmLabel: string
  danger?: boolean
  busy: boolean
  error: string
  onCancel: () => void
  onConfirm: (event: FormEvent<HTMLFormElement>) => void
}

export function ConfirmDialog({ title, children, confirmLabel, danger, busy, error, onCancel, onConfirm }: ConfirmProps) {
  const heading = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    const opener = document.activeElement
    element.showModal()
    element.querySelector<HTMLElement>('textarea, [data-cancel]')?.focus()
    return () => {
      element.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(<dialog className="ui-dialog" aria-labelledby={heading} ref={dialog}
    onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}>
    <h2 id={heading}>{title}</h2>
    <form method="post" autoComplete="off" onSubmit={event => {
      event.preventDefault()
      if (!busy) onConfirm(event)
    }}>
      {children}
      {error && <Notice>{error}</Notice>}
      <div className="ui-dialog-actions">
        <Button type="button" variant="secondary" data-cancel="" disabled={busy} onClick={onCancel}>Отмена</Button>
        <Button type="submit" variant={danger ? 'danger' : 'primary'} loading={busy}>{confirmLabel}</Button>
      </div>
    </form>
  </dialog>, document.body)
}
