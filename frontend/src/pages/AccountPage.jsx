import { useRef, useState } from 'react'
import { Brand, PageLink } from '../components/AppShell.jsx'
import { validateAccountForm } from '../services/accountState.js'

function AccountField({ name, label, type = 'text', autoComplete, error, hint }) {
  const [visible, setVisible] = useState(false)
  const password = type === 'password'
  return <div className="field account-field">
    <label htmlFor={name}>{label}</label>
    <div className={password ? 'password-field' : ''}>
      <input required id={name} name={name} type={password && visible ? 'text' : type}
        autoComplete={autoComplete} aria-invalid={Boolean(error)}
        aria-describedby={[hint && name + '-hint', error && name + '-error'].filter(Boolean).join(' ') || undefined} />
      {password && <button type="button" aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
        onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button>}
    </div>
    {hint && <p id={name + '-hint'} className="muted">{hint}</p>}
    {error && <p className="status-error" id={name + '-error'} role="alert">{error}</p>}
  </div>
}

export default function AccountPage({ mode, navigate, submit, guest, unavailable, retry }) {
  const registration = mode === 'register'
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const busy = useRef(false)

  async function send(event) {
    event.preventDefault()
    if (busy.current) return
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    const { errors: invalid, payload } = validateAccountForm(mode, fields)
    setErrors(invalid)
    setMessage('')
    const first = Object.keys(invalid)[0]
    if (first) {
      form.elements.namedItem(first).focus()
      return
    }
    busy.current = true
    setPending(true)
    try {
      if (await submit(mode, payload)) navigate('/home', { replace: true })
    } catch (error) {
      if (error.field) {
        setErrors({ [error.field]: error.message })
        form.elements.namedItem(error.field)?.focus()
      } else setMessage(error.message)
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  return <main className="auth-layout">
    <div className="auth-intro">
      <Brand />
      <p>Your airport travel companion. Find your way through the terminal, one step at a time.</p>
    </div>
    <section className="panel auth-panel" aria-labelledby="auth-title">
      <h1 id="auth-title" tabIndex={-1}>{registration ? 'Create your account' : 'Login'}</h1>
      {unavailable && <div className="status-error" role="alert">
        <p>{unavailable}</p><button type="button" onClick={retry}>Retry session check</button>
      </div>}
      <form className="account-form" noValidate onSubmit={send} aria-busy={pending}>
        {registration && <AccountField name="full_name" label="Full name" autoComplete="name" error={errors.full_name} />}
        <AccountField name="email" label="Email address" type="email" autoComplete="email" error={errors.email} />
        <AccountField name="password" label="Password" type="password"
          autoComplete={registration ? 'new-password' : 'current-password'} error={errors.password}
          hint={registration ? 'Use 15 to 256 characters. Spaces and Unicode are welcome.' : undefined} />
        {registration && <AccountField name="confirm" label="Confirm password" type="password"
          autoComplete="new-password" error={errors.confirm} />}
        {message && <p className="status-error" role="alert">{message}</p>}
        <button type="submit" className="primary" disabled={pending}>
          {pending ? (registration ? 'Creating account…' : 'Signing in…') : (registration ? 'Create Account' : 'Login')}
        </button>
      </form>
      {registration && <p className="muted">Email ownership is currently unverified.</p>}
      <p>{registration ? 'Already have an account?' : 'New to AeroGuide?'}{' '}
        <PageLink href={registration ? '/login' : '/register'} navigate={(next) => { if (!busy.current) navigate(next) }}
          aria-disabled={pending || undefined}>{registration ? 'Login' : 'Register'}</PageLink>
      </p>
      <button type="button" onClick={guest} disabled={pending}>Continue as Guest</button>
    </section>
  </main>
}
