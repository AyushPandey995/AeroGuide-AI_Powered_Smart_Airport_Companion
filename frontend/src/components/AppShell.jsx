import { useRef } from 'react'
import { airportApi } from '../services/airportApi.js'
import { useResource } from '../services/useResource.js'

export function Brand() {
  return <div className="brand">
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#0F766E" />
      <path d="M7 23 20 9l3 13-6-4-4 5z" fill="white" />
      <path d="m10 24 10-15" stroke="#CCFBF1" strokeWidth="1.3" />
    </svg>
    <span>AeroGuide</span>
  </div>
}

export function PageLink({ href, navigate, children, ...props }) {
  return <a href={href} {...props} onClick={(event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(href)
  }}>{children}</a>
}

export default function AppShell({ path, account, navigate, logout, logoutState, children }) {
  const health = useResource('health', airportApi.health)
  const menu = useRef(null)
  const authed = account.kind === 'authenticated'
  const connection = health.data?.status === 'ok' ? 'API connected'
    : health.status === 'loading' ? 'Connecting to API…' : 'API unavailable'

  function openPage(next) {
    if (menu.current) menu.current.open = false
    navigate(next)
  }

  return <>
    <a className="skip-link" href="#page-content">Skip to content</a>
    <header className="app-header">
      <PageLink className="brand-link" href="/home" navigate={openPage}><Brand /></PageLink>
      <nav className="app-nav" aria-label="Main navigation">
        <PageLink href="/home" navigate={openPage} aria-current={path === '/home' ? 'page' : undefined}>Home</PageLink>
        <PageLink href="/navigation" navigate={openPage} aria-current={path === '/navigation' ? 'page' : undefined}>Airport Navigation</PageLink>
        <PageLink href="/facilities" navigate={openPage} aria-current={path === '/facilities' ? 'page' : undefined}>Find Facilities</PageLink>
        {authed && <PageLink href="/profile" navigate={openPage}
          aria-current={path === '/profile' ? 'page' : undefined}>My Profile</PageLink>}
      </nav>
      <div className="header-status">
        <span className="connection" role="status"><i data-online={connection === 'API connected'} />{connection}</span>
        {health.status === 'error' && <button type="button" onClick={health.retry}>Retry API</button>}
        {authed ? <details className="account-menu" ref={menu} onKeyDown={(event) => {
          if (event.key === 'Escape' && menu.current.open) {
            menu.current.open = false
            menu.current.querySelector('summary').focus()
          }
        }}>
          <summary>Account<span className="sr-only"> menu</span></summary>
          <div className="account-menu-panel">
            <p className="muted">Signed in</p>
            <PageLink href="/profile" navigate={openPage}>My Profile</PageLink>
            <button type="button" onClick={logout} disabled={logoutState.pending}>{logoutState.pending ? 'Signing out…' : 'Logout'}</button>
          </div>
        </details> : <>
          <span className="guest">Guest</span>
          <PageLink href="/login" navigate={openPage}>Login</PageLink>
          <PageLink href="/register" navigate={openPage}>Register</PageLink>
        </>}
      </div>
    </header>
    {logoutState.error && <p className="workspace status-error" role="alert">{logoutState.error}</p>}
    <main className={path === '/navigation' ? 'workspace' : 'workspace app-content'} id="page-content" tabIndex={-1}>
      {children}
    </main>
  </>
}
