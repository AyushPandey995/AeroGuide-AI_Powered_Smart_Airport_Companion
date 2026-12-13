import { PageLink } from '../components/AppShell.jsx'
import { airportLabel } from '../components/AirportSelectors.jsx'
import StatusMessage from '../components/StatusMessage.jsx'

function DashboardCard({ title, children }) {
  return <section className="panel dashboard-card">
    <h2>{title}</h2>
    {children}
  </section>
}

export default function HomePage({ account, airports, airport, onAirport, navigate }) {
  const firstName = account.user?.full_name.split(/\s+/)[0]
  return <>
    <section className="panel home-welcome">
      <p className="muted">{account.user ? 'Signed in' : 'Guest mode'}</p>
      <h1 tabIndex={-1}>{firstName ? `Welcome, ${firstName}` : 'Welcome to AeroGuide, guest'}</h1>
      <p>Explore the terminal, plan a route and follow step-by-step directions on the indoor map.</p>
      <PageLink className="primary action-link" href="/navigation" navigate={navigate}>Open Airport Navigation</PageLink>
    </section>
    <div className="dashboard-grid">
      <DashboardCard title="Find Facilities">
        <p>Find reachable facilities ranked by estimated travel time from your starting location.</p>
        <PageLink href="/facilities" navigate={navigate}>Find Facilities</PageLink>
      </DashboardCard>
      <DashboardCard title="Selected airport">
        <StatusMessage resource={airports} loading="Loading airport catalog…" empty="No airports are available." />
        {airports.data?.length > 1 && <label className="field">Airport
          <select value={airport?.id ?? ''} onChange={(event) => onAirport(event.target.value)}>
            {!airport && <option value="">Select an airport</option>}
            {airports.data.map((item) => <option key={item.id} value={item.id}>{airportLabel(item)}</option>)}
          </select>
        </label>}
        {airport && airports.data?.length === 1 && <p>{airportLabel(airport)}</p>}
        {airport && <p className="muted">Academic demonstration. Illustrative schematics are not to scale.</p>}
      </DashboardCard>
    </div>
  </>
}
