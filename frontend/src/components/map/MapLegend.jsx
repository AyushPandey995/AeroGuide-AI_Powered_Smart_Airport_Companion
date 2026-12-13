import { facilityIcon, legendCategories } from './facilityIcons.js'

export default function MapLegend() {
  return <details className="map-legend">
    <summary>Map legend</summary>
    <ul aria-label="Map symbols">
      <li><span className="legend-symbol start" aria-hidden="true">S</span> Starting location</li>
      <li><span className="legend-symbol end" aria-hidden="true">D</span> Destination</li>
      <li><span className="legend-line" aria-hidden="true" /> Active route</li>
      <li><span className="legend-line active" aria-hidden="true" /> Current direction step</li>
      {legendCategories.map(([category, label]) => {
        const { tone, path } = facilityIcon(category)
        return <li key={category}><span className={`legend-symbol tone-${tone}`}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={path} /></svg>
        </span>{label}</li>
      })}
    </ul>
  </details>
}
