export default function MapControls({ onZoom, onFit, onReset, exploring, onExplore }) {
  return <div className="map-controls" aria-label="Map controls">
    <button type="button" aria-label="Zoom in" onClick={() => onZoom(1)}>+</button>
    <button type="button" aria-label="Zoom out" onClick={() => onZoom(-1)}>−</button>
    <button type="button" onClick={onFit}>Fit floor</button>
    <button type="button" onClick={onReset}>Reset map</button>
    <button type="button" className="map-explore" aria-pressed={exploring} onClick={onExplore}>
      {exploring ? 'Stop exploring' : 'Explore map'}
    </button>
  </div>
}
