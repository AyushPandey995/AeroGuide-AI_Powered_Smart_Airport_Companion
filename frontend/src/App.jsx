import { useCallback, useEffect, useState } from 'react'
import AppShell from './components/AppShell.jsx'
import AccountPage from './pages/AccountPage.jsx'
import FacilityFinderPage from './pages/FacilityFinderPage.jsx'
import HomePage from './pages/HomePage.jsx'
import NavigationPage from './pages/NavigationPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import { accountPath } from './services/accountState.js'
import { airportApi } from './services/airportApi.js'
import { useAccount } from './services/useAccount.js'
import { useResource } from './services/useResource.js'

export default function App() {
  const { account, enterGuest, submit, logout, retry } = useAccount()
  const [requestedPath, setPath] = useState(window.location.pathname)
  const [airportId, setAirport] = useState('')
  const [logoutState, setLogoutState] = useState({})
  const [handoff, setHandoff] = useState(null)
  const path = accountPath(requestedPath, account.kind)
  const hasAccess = account.kind === 'authenticated' || account.kind === 'guest'
  const airports = useResource(hasAccess && 'airports', airportApi.airports)
  const airport = airports.data?.find((item) => item.id === airportId) ??
    (airports.data?.length === 1 ? airports.data[0] : null)

  const navigate = useCallback((next, { replace = false } = {}) => {
    if (window.location.pathname === next) return
    if (replace) window.history.replaceState(null, '', next)
    else window.history.pushState(null, '', next)
    setPath(next)
  }, [])

  useEffect(() => {
    const readPath = () => setPath(window.location.pathname)
    window.addEventListener('popstate', readPath)
    return () => window.removeEventListener('popstate', readPath)
  }, [])

  useEffect(() => {
    if (path !== requestedPath) navigate(path, { replace: true })
  }, [path, requestedPath, navigate])

  useEffect(() => {
    if (path !== '/navigation') setHandoff(null)
  }, [path])

  const consumeHandoff = useCallback((used) => {
    setHandoff((current) => current === used ? null : current)
  }, [])

  function openFacilityRoute(intent) {
    setAirport(intent.airportId)
    setHandoff(intent)
    navigate('/navigation')
  }

  useEffect(() => {
    const heading = document.querySelector('main h1') ?? document.querySelector('#page-content')
    heading?.focus()
    window.scrollTo(0, 0)
  }, [path, account.kind])

  async function signOut() {
    if (logoutState.pending) return
    setLogoutState({ pending: true })
    try {
      if (await logout()) navigate('/login', { replace: true })
      setLogoutState({})
    } catch (error) {
      setLogoutState({ error: error.message })
    }
  }

  if (account.kind === 'loading') {
    return <main className="workspace app-content"><p role="status">Checking your AeroGuide session…</p></main>
  }
  if (path === '/login' || path === '/register') {
    return <AccountPage key={path} mode={path.slice(1)} navigate={navigate} submit={submit}
      unavailable={account.kind === 'error' && account.message} retry={retry}
      guest={() => { if (enterGuest()) navigate('/home', { replace: true }) }} />
  }
  return <AppShell path={path} account={account} navigate={navigate} logout={signOut} logoutState={logoutState}>
    {path === '/navigation' && <NavigationPage airports={airports} airport={airport} onAirport={setAirport}
      handoff={handoff} onConsumeHandoff={consumeHandoff} />}
    {path === '/facilities' && <FacilityFinderPage airports={airports} airport={airport} onAirport={setAirport}
      onNavigate={openFacilityRoute} />}
    {path === '/profile' && <ProfilePage user={account.user} logout={signOut} pending={logoutState.pending} />}
    {path === '/home' && <HomePage account={account} airports={airports} airport={airport} onAirport={setAirport} navigate={navigate} />}
  </AppShell>
}
