import FacilityCategoryPicker from './FacilityCategoryPicker.jsx'
import FacilityLocationPicker from './FacilityLocationPicker.jsx'
import FinderIcon from './FinderIcon.jsx'
import PassengerSimulation from './PassengerSimulation.jsx'
import StatusMessage from './StatusMessage.jsx'
import { simulationLabel } from '../services/facilitySearch.js'
import { floorLabel } from '../services/floorLabel.js'

export default function FacilitySearchForm({
  draft, onChange, choices, locations, locationHint, onLocate, onConfirmLocation, categoryProps, terminals,
  destinationFloors, simulation, canSearch, pending, onSearch, unknownAccessibility, airportSelectors,
}) {
  const terminal = terminals.data?.find(({ id }) => id === draft.destinationTerminal)
  const floor = destinationFloors.data?.find(({ id }) => id === draft.destinationFloor)
  const scope = terminal ? `${terminal.name} · ${floor ? floorLabel(floor.level, floor.label) : 'All levels'}` : 'All terminals'
  const preference = draft.preference === 'step_free' ? 'Step-free' : 'Fastest'
  return <form className="finder-form" onSubmit={(event) => { event.preventDefault(); if (canSearch) onSearch() }}>
    <section className="finder-section" aria-labelledby="finder-location-title">
      <h2 id="finder-location-title">1. Where are you?</h2>
      <p className="muted">Choose your airport and the place in the terminal where you want to start.</p>
      {airportSelectors}
      <StatusMessage resource={locations} loading="Loading starting locations…" empty="No starting locations are available." />
      <FacilityLocationPicker key={choices.key} options={choices.items} selected={draft.start}
        onSelect={(start) => onChange({ start, confirmedScreened: false })} />
      <button className="finder-location-action" type="button" onClick={onLocate}>
        <FinderIcon name="location" />Use current location
      </button>
      {locationHint && <div className="notice" role="status">
        {locationHint.message}
        {locationHint.choice && <button type="button" onClick={onConfirmLocation}>Confirm {locationHint.choice.label}</button>}
        <button type="button" onClick={() => document.getElementById('facility-start-search')?.focus()}>Choose manually</button>
      </div>}
    </section>
    <FacilityCategoryPicker {...categoryProps} />
    <section className="finder-section" aria-labelledby="finder-passenger-title">
      <h2 id="finder-passenger-title">3. Passenger status</h2>
      <PassengerSimulation draft={draft} onChange={onChange} finder />
    </section>
    <details className="finder-disclosure finder-advanced">
      <summary>
        <span>Advanced search options<small>{scope} · {preference}</small></span>
        <FinderIcon name="chevron" />
      </summary>
      <div className="finder-disclosure-body">
        <div className="finder-advanced-fields">
          <label className="field">Destination terminal
            <select id="facility-destination-terminal" value={draft.destinationTerminal} onChange={(event) => onChange({
              destinationTerminal: event.target.value, destinationFloor: '',
            })}>
              <option value="">All terminals</option>
              {(terminals.data ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="field">Destination floor
            <select id="facility-destination-floor" value={draft.destinationFloor} disabled={!draft.destinationTerminal}
              onChange={(event) => onChange({ destinationFloor: event.target.value })}>
              <option value="">All levels</option>
              {(destinationFloors.data ?? []).map((item) => <option key={item.id} value={item.id}>{floorLabel(item.level, item.label)}</option>)}
            </select>
          </label>
          <label className="field">Route preference
            <select id="facility-preference" value={draft.preference} onChange={(event) => onChange({ preference: event.target.value })}>
              <option value="fastest">Fastest</option>
              <option value="step_free">Step-free</option>
              <option value="shortest_distance" disabled>Shortest distance · unavailable</option>
            </select>
          </label>
        </div>
        <StatusMessage resource={destinationFloors} loading="Loading destination floors…" />
        <p className="muted">
          {unknownAccessibility && 'Step-free routes cannot currently be verified at this airport. A facility at your starting point can still appear. '}
          Shortest-distance search is unavailable. Facility types do not certify route accessibility.
        </p>
      </div>
    </details>
    <div className="finder-section facility-search-action">
      <button type="submit" className="primary" disabled={!canSearch || pending}>{pending ? 'Searching…' : 'Search'}</button>
      <p aria-live="polite">Passenger simulation <strong>{simulationLabel(simulation)}</strong></p>
      {!canSearch && (!draft.start || !draft.choice) &&
        <span className="muted finder-search-hint">Choose a starting location and category to search.</span>}
    </div>
  </form>
}
