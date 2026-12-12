export default function MapLegend() {
  return <ul className="map-legend" aria-label="Map legend">
    <li><span className="legend-symbol start">S</span> Start</li>
    <li><span className="legend-symbol end">D</span> Destination</li>
    <li><span className="legend-symbol checkpoint">✓</span> Checkpoint</li>
    <li><span className="legend-line route" /> Route</li>
    <li><span className="legend-line active" /> Selected step</li>
  </ul>
}
