import { simulationFor } from '../services/facilitySearch.js'

export default function PassengerSimulation({ draft, onChange, screenedDestination = false, finder = false }) {
  const screenedStart = draft.start?.node.access_zone === 'screened'
  const { eligibility } = simulationFor(draft)
  const eligible = eligibility === 'eligible_departure'
  const options = [
    { value: 'landside_only', name: finder ? 'Landside access only' : 'Landside only',
      description: 'Facilities you can reach without entering screened areas.' },
    { value: 'eligible_departure', name: 'Eligible departing passenger',
      description: 'Simulated access through permitted security checkpoints.' },
  ]
  return <fieldset className={finder ? 'finder-passenger' : undefined}>
    <legend className={finder ? 'sr-only' : undefined}>Passenger simulation</legend>
    <div className={finder ? 'finder-passenger-choices' : undefined}>
      {options.map(({ value, name, description }) => <label key={value} className={finder ? 'finder-passenger-card' : 'check-row'}>
        <input type="radio" name="eligibility" value={value} checked={eligibility === value}
          onChange={() => onChange({ eligibility: value, confirmedScreened: false })} />
        {finder ? <span><strong>{name}</strong><small>{description}</small></span> : name}
      </label>)}
    </div>
    {finder && eligible && !screenedStart && <p className="finder-screening-state">Screening status · Not yet screened</p>}
    {screenedStart && eligible && <label className={finder ? 'finder-screening-state check-row' : 'check-row'}>
      <input type="checkbox" checked={draft.confirmedScreened}
        onChange={(event) => onChange({ confirmedScreened: event.target.checked })} />
      {finder ? 'Already screened' : 'Already screened in this simulation'}
    </label>}
    {screenedStart && !eligible && <p className="warning-text">A screened starting point requires an eligible passenger and explicit confirmation.</p>}
    {screenedStart && eligible && !draft.confirmedScreened &&
      <p className="warning-text">Confirm simulated screening to start from this screened location.</p>}
    {!screenedStart && screenedDestination && !eligible && <p className="warning-text">The destination is in a screened area.</p>}
    <p className="muted">Academic simulation only. This does not grant airport clearance.</p>
  </fieldset>
}
