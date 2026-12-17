import { useState } from 'react'
import { floorLabel } from '../services/floorLabel.js'

const preferences = { fastest: 'Fastest', step_free: 'Step-free', shortest_distance: 'Shortest distance' }
const timeLabel = (seconds) => `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} sec`

export default function RouteDirections({ route, selectedStep, onStep, draft, terminalNames, mapNotice }) {
  const [expanded, setExpanded] = useState(true)
  const start = route?.nodes[0]
  const end = route?.nodes.at(-1)
  const place = (node) => `${terminalNames[node.terminal_id] ?? node.terminal_id} · ${floorLabel(node.floor_level, node.floor_label)}`

  return <section className="panel directions" data-expanded={expanded} aria-labelledby="directions-title">
    <div className="panel-title">
      <h2 id="directions-title">Directions</h2>
      <button className="mobile-toggle" type="button" aria-expanded={expanded} aria-controls="directions-body"
        onClick={() => setExpanded((value) => !value)}>{expanded ? 'Hide' : 'Show'}</button>
    </div>
    <div className="panel-body" id="directions-body">
      {!route ? <p className="muted">Choose a start and destination, then find a route to see directions.</p> : <>
        <div className="summary">
          <span className="muted">Estimated travel time</span>
          <strong className="route-time" aria-live="polite">{timeLabel(route.estimated_travel_time_seconds)}</strong>
          <span className="muted">{preferences[route.preference]}</span>
          <dl>
            <div><dt>Start</dt><dd>{draft.start?.label || start.label || 'Selected start'}<small>{place(start)}</small></dd></div>
            <div><dt>End</dt><dd>{draft.destination?.label || end.label || 'Selected destination'}<small>{place(end)}</small></dd></div>
            {route.total_distance_m != null && route.distance_status !== 'not_applicable' &&
              <div><dt>Distance</dt><dd>{route.total_distance_m} m · {route.distance_status}</dd></div>}
          </dl>
          {route.checkpoints.length > 0 && <p className="warning-text">Simulated checkpoints · {
            route.checkpoints.map((item) => route.nodes[item.node_index]?.label || 'Checkpoint').join(', ')
          }</p>}
          {route.accessibility.step_free_status === 'yes' && <p>Step-free according to the graph.</p>}
          {route.accessibility.step_free_status === 'no' && <p>This route includes a non-step-free connection.</p>}
          {route.accessibility.step_free_status === 'unknown' && <p className="muted">Step-free status unknown.</p>}
        </div>
        <ol className="steps" aria-label="Route steps">
          {route.instructions.map((instruction, index) => <li key={index}>
            <button type="button" aria-current={selectedStep === index ? 'step' : undefined}
              onClick={() => onStep(index)}>
              <span className="step-number">{index + 1}</span><span>{instruction.text}</span>
            </button>
          </li>)}
        </ol>
        <div className="planner-tools">
          <button type="button" disabled={selectedStep <= 0} onClick={() => onStep(selectedStep - 1)}>Previous step</button>
          <button type="button" disabled={selectedStep >= route.instructions.length - 1}
            onClick={() => onStep(selectedStep + 1)}>Next step</button>
        </div>
        <details className="route-notes">
          <summary>Route notes</summary>
          <ul>{route.warnings.filter((warning) => warning !== mapNotice).map((warning) =>
            <li key={warning}>{warning}</li>)}</ul>
        </details>
      </>}
    </div>
  </section>
}
