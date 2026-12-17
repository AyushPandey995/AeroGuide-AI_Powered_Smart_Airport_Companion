import StatusMessage from './StatusMessage.jsx'
import { floorLabel } from '../services/floorLabel.js'

export const airportLabel = (airport) => airport.iata_code
  ? `${airport.name} (${airport.iata_code})` : airport.name

function CatalogSelect({ label, resource, value, labelFor, onChange }) {
  const options = resource.data ?? []
  return <div className="catalog-field">
    <label htmlFor={label}>{label}</label>
    <select id={label} value={value} onChange={(event) => onChange(event.target.value)} disabled={!options.length}>
      {!value && <option value="">Select {label.toLowerCase()}</option>}
      {options.map((option) => <option key={option.id} value={option.id}>{labelFor(option)}</option>)}
    </select>
    <StatusMessage resource={resource} loading={`Loading ${label.toLowerCase()} options…`}
      empty={`No ${label.toLowerCase()} options available.`} />
  </div>
}

export default function AirportSelectors({ airports, terminals, floors, airport, terminal, floor, onAirport, onTerminal, onFloor }) {
  return <section className="catalog" aria-label="Airport and map selection">
    <CatalogSelect label="Airport" resource={airports} value={airport} labelFor={airportLabel} onChange={onAirport} />
    <CatalogSelect label="Terminal" resource={terminals} value={terminal} labelFor={(item) => item.name} onChange={onTerminal} />
    <CatalogSelect label="Floor" resource={floors} value={floor} labelFor={(item) => floorLabel(item.level, item.label)} onChange={onFloor} />
  </section>
}
