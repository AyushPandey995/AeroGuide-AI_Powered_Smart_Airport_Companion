import { formatFacilityTime, outcomeHeading } from '../services/facilitySearch.js'
import FinderIcon from './FinderIcon.jsx'
import { floorLabel } from '../services/floorLabel.js'

function FacilityResultCard({ item, first, onNavigate, onDetails, disabled }) {
  return <li className={first ? 'facility-card nearest-card' : 'facility-card'}>
    {first && <p className="finder-nearest-label">Nearest reachable facility</p>}
    <div className="finder-result-main">
      <div>
        <h3>{item.facility_name}</h3>
        <p className="muted">{item.category.name} · {item.terminal_name} · {floorLabel(item.floor_level, item.floor_label)}</p>
      </div>
      <p className="finder-result-time"><strong>{formatFacilityTime(item.estimated_travel_time_seconds)}</strong>
        {item.total_distance_m != null && item.distance_status !== 'not_applicable' &&
          <small>{item.total_distance_m} m ({item.distance_status})</small>}</p>
    </div>
    {item.checkpoint_required && <p className="warning-text">Simulated checkpoint required</p>}
    <div className="finder-result-footer">
      <p className="muted">Facility {item.verification_status} · Route {item.route_verification_status}</p>
      <div className="finder-result-actions">
        <button type="button" onClick={(event) => onDetails(item, event.currentTarget)}
          disabled={disabled} aria-label={`View details for ${item.facility_name}`}>View details</button>
        <button className={first ? 'primary finder-navigate' : 'finder-navigate'} type="button" onClick={() => onNavigate(item)}
          disabled={disabled} aria-label={`Navigate to ${item.facility_name}`}><FinderIcon name="directions" />Navigate</button>
      </div>
    </div>
  </li>
}

export default function FacilityResults({ search, onMore, onRetry, onNavigate, onDetails }) {
  const pending = search.status === 'loading'
  const outcome = search.status === 'ready' && outcomeHeading[search.outcome]
  return <section className="facility-panel finder-section" aria-labelledby="facility-results-title">
    <h2 id="facility-results-title">Nearby facilities</h2>
    <div aria-live="polite">
      {search.status === 'idle' && <div className="finder-empty">
        <FinderIcon name="search" />
        <h3>Find a place near your starting point</h3>
        <p className="muted">Choose where you are and what you need, then select Search. Reachable facilities appear here in order of estimated travel time.</p>
      </div>}
      {pending && <p>Searching permitted routes…</p>}
      {search.status === 'ready' && search.outcome === 'ok' &&
        <p className="muted">{search.total} reachable {search.total === 1 ? 'facility' : 'facilities'} · Showing {search.results.length}</p>}
      {outcome && <div className={search.outcome === 'no_reachable_facilities' ? 'notice' : 'finder-empty finder-no-matches'}>
        <h3>{outcome}</h3>
        {search.outcome === 'no_reachable_facilities'
          ? <p>Some airport facilities may be beyond security. Review your passenger simulation settings before trying again. Your settings are unchanged.</p>
          : <p>No public facilities match these categories and destination filters.</p>}
      </div>}
    </div>
    {search.status === 'error' && <div className="status-error" role="alert">
      <h3>{search.error.retryable ? 'Search could not load' : 'Search could not be completed'}</h3>
      <p>{search.error.message}</p>
      {search.error.retryable && <button type="button" onClick={onRetry}>Retry search</button>}
    </div>}
    {!!search.results.length && <ol className="facility-results-list">
      {search.results.map((item, index) => <FacilityResultCard key={item.facility_id} item={item}
        first={index === 0} onNavigate={onNavigate} onDetails={onDetails} disabled={pending} />)}
    </ol>}
    {search.status === 'ready' && search.hasMore && <button type="button" onClick={onMore}>Show more</button>}
    {search.warnings?.map((warning) => <p className="muted" key={warning}>{warning}</p>)}
  </section>
}
