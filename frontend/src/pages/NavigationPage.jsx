import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AirportSelectors from '../components/AirportSelectors.jsx'
import NavigationPlanner from '../components/NavigationPlanner.jsx'
import RouteDirections from '../components/RouteDirections.jsx'
import StatusMessage from '../components/StatusMessage.jsx'
import IndoorMap from '../components/map/IndoorMap.jsx'
import { airportApi } from '../services/airportApi.js'
import { suggestStartingNode } from '../services/location.js'
import { passengerLocations } from '../components/map/schematic.js'
import { useResource } from '../services/useResource.js'

const initialDraft = {
  start: null, destination: null, eligibility: 'landside_only', confirmedScreened: false, preference: 'fastest',
}
const idleRoute = { status: 'idle' }
const selectValid = (options, id) => options?.find((item) => item.id === id) ?? (options?.length === 1 ? options[0] : null)

export default function NavigationPage() {
  const [airportId, setAirport] = useState('')
  const [terminalId, setTerminal] = useState('')
  const [floorId, setFloor] = useState('')
  const [draft, setDraft] = useState(initialDraft)
  const [result, setResult] = useState(idleRoute)
  const [step, setStep] = useState(0)
  const [locationHint, setLocationHint] = useState(null)
  const pendingRoute = useRef(null)
  const health = useResource('health', airportApi.health)
  const airports = useResource('airports', airportApi.airports)
  const airport = selectValid(airports.data, airportId)
  const airportKey = airport?.id
  const loadTerminals = useCallback((signal) => airportApi.terminals(airportKey, signal), [airportKey])
  const terminals = useResource(airportKey, loadTerminals)
  const terminal = selectValid(terminals.data, terminalId)
  const terminalKey = terminal?.id
  const loadFloors = useCallback((signal) => airportApi.floors(airportKey, terminalKey, signal), [airportKey, terminalKey])
  const floors = useResource(terminalKey && JSON.stringify([airportKey, terminalKey]), loadFloors)
  const floor = selectValid(floors.data, floorId)
  const floorKey = floor?.id
  const loadGraph = useCallback(async (signal) => {
    const [nodes, edges, facilities] = await Promise.all([
      airportApi.nodes(airportKey, terminalKey, floorKey, signal),
      airportApi.edges(airportKey, terminalKey, floorKey, signal),
      airportApi.facilities(airportKey, terminalKey, floorKey, signal),
    ])
    return { nodes, edges, facilities }
  }, [airportKey, terminalKey, floorKey])
  const graph = useResource(floorKey && JSON.stringify([airportKey, terminalKey, floorKey]), loadGraph)
  const options = useMemo(() => graph.data ? passengerLocations(graph.data) : [], [graph.data])
  const route = result.status === 'ready' ? result.route : null
  const screenedStart = draft.start?.node.access_zone === 'screened'
  const canFind = Boolean(airportKey && draft.start && draft.destination &&
    (!screenedStart || (draft.eligibility === 'eligible_departure' && draft.confirmedScreened)))
  const stepFreeUnavailable = draft.start?.node.id !== draft.destination?.node.id || !draft.start
    ? Boolean(terminals.data?.length === 1 && floors.data?.length === 1 && graph.data?.edges.length &&
      graph.data.edges.every((item) => item.step_free_status === 'unknown'))
    : false

  useEffect(() => () => pendingRoute.current?.abort(), [])

  function clearRoute() {
    pendingRoute.current?.abort()
    pendingRoute.current = null
    setResult(idleRoute)
    setStep(0)
  }

  function updateDraft(changes) {
    clearRoute()
    setDraft((current) => ({ ...current, ...changes }))
  }

  function changeAirport(id) {
    clearRoute()
    setAirport(id)
    setTerminal('')
    setFloor('')
    setLocationHint(null)
    setDraft((current) => ({ ...current, start: null, destination: null, confirmedScreened: false }))
  }

  function changeTerminal(id) {
    updateDraft({ start: null, destination: null, confirmedScreened: false })
    setTerminal(id)
    setFloor('')
    setLocationHint(null)
  }

  function setStart(start) {
    setLocationHint(null)
    updateDraft({ start, confirmedScreened: false })
  }

  async function findRoute() {
    if (!canFind) return
    clearRoute()
    const controller = new AbortController()
    pendingRoute.current = controller
    setResult({ status: 'loading' })
    try {
      const nextRoute = await airportApi.route(airportKey, {
        start_node_id: draft.start.node.id,
        destination_node_id: draft.destination.node.id,
        preference: draft.preference,
        simulation: {
          eligibility: draft.eligibility,
          initial_screening_state: screenedStart ? 'screened' : 'unscreened',
        },
      }, controller.signal)
      if (pendingRoute.current !== controller) return
      setResult({ status: 'ready', route: nextRoute })
      showRouteFloor(nextRoute.nodes[0])
    } catch (error) {
      if (pendingRoute.current === controller) setResult({ status: 'error', message: error.message })
    } finally {
      if (pendingRoute.current === controller) pendingRoute.current = null
    }
  }

  function showRouteFloor(node) {
    setTerminal(node.terminal_id)
    setFloor(node.floor_id)
  }

  function chooseStep(index) {
    const instruction = route?.instructions[index]
    if (!instruction) return
    setStep(index)
    showRouteFloor(route.nodes[instruction.node_index])
  }

  const mapNotice = floor?.verification_status === 'illustrative' ? floor.label : ''
  const connection = health.data?.status === 'ok' ? 'API connected'
    : health.status === 'loading' ? 'Connecting to API…' : 'API unavailable'

  return <>
    <header className="app-header">
      <div className="brand">
        <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
          <rect width="32" height="32" rx="7" fill="#0F766E" />
          <path d="M7 23 20 9l3 13-6-4-4 5z" fill="white" />
          <path d="m10 24 10-15" stroke="#CCFBF1" strokeWidth="1.3" />
        </svg>
        <h1>AeroGuide</h1>
      </div>
      <div className="header-status">
        <span className="guest">Guest</span>
        <span className="connection" role="status"><i data-online={connection === 'API connected'} />{connection}</span>
        {health.status === 'error' && <button type="button" onClick={health.retry}>Retry API</button>}
      </div>
    </header>
    <main className="workspace">
      <AirportSelectors airports={airports} terminals={terminals} floors={floors}
        airport={airportKey ?? ''} terminal={terminalKey ?? ''} floor={floorKey ?? ''}
        onAirport={changeAirport} onTerminal={changeTerminal} onFloor={setFloor} />
      {mapNotice && <p className="map-notice">{mapNotice}</p>}
      <div className="navigation-grid">
        <NavigationPlanner key={JSON.stringify([airportKey, terminalKey])} options={options} draft={draft}
          onStart={setStart} onDestination={(destination) => updateDraft({ destination })}
          onSwap={() => { setLocationHint(null); updateDraft({ start: draft.destination, destination: draft.start, confirmedScreened: false }) }}
          onChange={updateDraft} onFind={findRoute} onClear={clearRoute} canFind={canFind} result={result}
          locationHint={locationHint} stepFreeUnavailable={stepFreeUnavailable}
          onLocate={async () => setLocationHint(await suggestStartingNode({ calibration: floor?.calibration_json }))}
          onOpenLocation={() => document.getElementById('start-node-search')?.focus()} />
        {graph.data && floor ? <IndoorMap graph={graph.data} options={options} floor={floor} route={route}
          step={step} start={draft.start} destination={draft.destination} onStart={setStart}
          onDestination={(destination) => updateDraft({ destination })} />
          : <section className="panel map-placeholder" aria-label="Indoor map">
            <h2>Indoor map</h2>
            {graph.status === 'idle' ? <p className="muted">Select an airport, terminal and floor to open the map.</p>
              : <StatusMessage resource={graph} loading="Loading map…" />}
          </section>}
        <RouteDirections route={route} selectedStep={step} onStep={chooseStep} draft={draft} mapNotice={mapNotice}
          terminalNames={Object.fromEntries((terminals.data ?? []).map((item) => [item.id, item.name]))} />
      </div>
    </main>
  </>
}
