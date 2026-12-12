import { useState } from 'react'
import LocationPicker from './LocationPicker.jsx'

export default function NavigationPlanner({
  options, draft, onStart, onDestination, onSwap, onChange, onFind, onClear, onLocate,
  locationHint, stepFreeUnavailable, result, canFind, onOpenLocation,
}) {
  const [expanded, setExpanded] = useState(true)
  const screenedStart = draft.start?.node.access_zone === 'screened'
  const eligible = draft.eligibility === 'eligible_departure'
  return <section className="panel planner" data-expanded={expanded} aria-labelledby="planner-title">
    <div className="panel-title">
      <h2 id="planner-title">Plan a route</h2>
      <button className="mobile-toggle" type="button" aria-expanded={expanded} aria-controls="planner-body"
        onClick={() => setExpanded((value) => !value)}>{expanded ? 'Hide' : 'Show'}</button>
    </div>
    <form id="planner-body" className="panel-body" onSubmit={(event) => { event.preventDefault(); onFind() }}>
      <LocationPicker id="start-node" label="Starting location" options={options} selected={draft.start} onSelect={onStart} />
      <div className="planner-tools">
        <button type="button" onClick={() => { setExpanded(true); onLocate() }}>Use current location</button>
        <button type="button" onClick={onSwap} disabled={!draft.start || !draft.destination}>Swap</button>
      </div>
      {locationHint && <div className="notice" role="status">
        {locationHint.message}
        <button type="button" onClick={onOpenLocation}>Choose manually</button>
      </div>}
      <LocationPicker id="destination-node" label="Destination" options={options} selected={draft.destination} onSelect={onDestination} />
      <label className="field">Route preference
        <select value={draft.preference} onChange={(event) => onChange({ preference: event.target.value })}>
          <option value="fastest">Fastest</option>
          <option value="step_free" disabled={stepFreeUnavailable && draft.preference !== 'step_free'}>Step-free</option>
          <option value="shortest_distance" disabled>Shortest distance · unavailable</option>
        </select>
      </label>
      <p className="muted preference-note">
        {stepFreeUnavailable && 'Step-free routes are unavailable on this floor because edge status is unknown. '}
        Shortest-distance optimization is unavailable.
      </p>
      <fieldset>
        <legend>Passenger simulation</legend>
        <label className="check-row"><input type="radio" name="eligibility" value="landside_only" checked={!eligible}
          onChange={() => onChange({ eligibility: 'landside_only', confirmedScreened: false })} /> Landside only</label>
        <label className="check-row"><input type="radio" name="eligibility" value="eligible_departure" checked={eligible}
          onChange={() => onChange({ eligibility: 'eligible_departure', confirmedScreened: false })} /> Eligible departing passenger</label>
        {screenedStart && eligible && <label className="check-row">
          <input type="checkbox" checked={draft.confirmedScreened}
            onChange={(event) => onChange({ confirmedScreened: event.target.checked })} />
          Already screened in this simulation
        </label>}
        {screenedStart && !eligible && <p className="warning-text">A screened starting point requires an eligible passenger and explicit confirmation.</p>}
        {!screenedStart && draft.destination?.node.access_zone === 'screened' && !eligible &&
          <p className="warning-text">The destination is in a screened area.</p>}
        <p className="muted">Academic simulation only. This does not grant airport clearance.</p>
      </fieldset>
      <div className="planner-tools">
        <button className="primary" type="submit" disabled={!canFind || result.status === 'loading'}>Find route</button>
        <button type="button" onClick={onClear} disabled={result.status === 'idle'}>Clear route</button>
      </div>
      {result.status === 'loading' && <p role="status">Calculating route…</p>}
      {result.status === 'error' && <p className="status-error" role="alert">{result.message}</p>}
    </form>
  </section>
}
