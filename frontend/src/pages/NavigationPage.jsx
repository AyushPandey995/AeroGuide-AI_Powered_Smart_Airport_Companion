import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AirportSelectors from '../components/AirportSelectors.jsx'
import FacilityDetailsPanel from '../components/FacilityDetailsPanel.jsx'
import NavigationPlanner from '../components/NavigationPlanner.jsx'
import RouteDirections from '../components/RouteDirections.jsx'
import StatusMessage from '../components/StatusMessage.jsx'
import IndoorMap from '../components/map/IndoorMap.jsx'
import { airportApi } from '../services/airportApi.js'
import { simulationFor, validStartingLocation } from '../services/facilitySearch.js'
import { suggestStartingNode } from '../services/location.js'
import { resolveHandoff } from '../services/navigationHandoff.js'
import { passengerLocations } from '../components/map/schematic.js'
import { useAirportFloor } from '../services/useAirportFloor.js'
import { useResource } from '../services/useResource.js'

const initialDraft = {
  start: null, destination: null, eligibility: 'landside_only', confirmedScreened: false, preference: 'fastest',
}
const idleRoute = { status: 'idle' }
export default function NavigationPage({ airports, airport, onAirport, handoff, onConsumeHandoff }) {
  const [terminalId, setTerminal] = useState('')
  const [floorId, setFloor] = useState('')
  const [draft, setDraft] = useState(initialDraft)
  const [result, setResult] = useState(idleRoute)
  const [step, setStep] = useState(0)
  const [locationHint, setLocationHint] = useState(null)
  const [handoffError, setHandoffError] = useState('')
  const [facilitySelection, setFacilitySelection] = useState(null)
  const pendingRoute = useRef(null)
  const airportKey = airport?.id
  const { terminals, terminal, floors, floor } = useAirportFloor(airportKey, terminalId, floorId)
  const terminalKey = terminal?.id
  const floorKey = floor?.id
  const loadGraph = useCallback(async (signal) => {
    const [nodes, edges, facilities] = await Promise.all([
      airportApi.nodes(airportKey, terminalKey, floorKey, signal),
      airportApi.edges(airportKey, terminalKey, floorKey, signal),
      airportApi.facilities(airportKey, terminalKey, floorKey, signal),
    ])
    return { nodes, edges, facilities }
  }, [airportKey, terminalKey, floorKey])
  const floorScope = floorKey && JSON.stringify([airportKey, terminalKey, floorKey])
  const graph = useResource(floorScope, loadGraph)
  const options = useMemo(() => graph.data ? passengerLocations(graph.data) : [], [graph.data])
  const selectedFacility = facilitySelection && facilitySelection.scope === floorScope
    ? options.find((item) => item.categoryId && item.key === facilitySelection.key)
    : null
  const selectFacility = useCallback((key) => setFacilitySelection({ key, scope: floorScope }), [floorScope])
  const route = result.status === 'ready' ? result.route : null
  const canFind = Boolean(airportKey && draft.destination && validStartingLocation(draft))
  const stepFreeUnavailable = draft.start?.node.id !== draft.destination?.node.id || !draft.start
    ? Boolean(terminals.data?.length === 1 && floors.data?.length === 1 && graph.data?.edges.length &&
      graph.data.edges.every((item) => item.step_free_status === 'unknown'))
    : false

  useEffect(() => () => pendingRoute.current?.abort(), [])

  useEffect(() => {
    if (!handoff) return
    if (handoff.airportId !== airportKey) {
      setHandoffError('The selected airport is unavailable. Choose your route locations again.')
      onConsumeHandoff(handoff)
      return
    }
    const controller = new AbortController()
    resolveHandoff(handoff, airportApi, controller.signal).then((prefilled) => {
      if (controller.signal.aborted) return
      setTerminal(handoff.start.terminalId)
      setFloor(handoff.start.floorId)
      setDraft(prefilled)
    }).catch(() => {
      if (!controller.signal.aborted) setHandoffError('The selected facility route could not be loaded. Choose your locations again.')
    }).finally(() => {
      if (!controller.signal.aborted) onConsumeHandoff(handoff)
    })
    return () => controller.abort()
  }, [handoff, airportKey, onConsumeHandoff])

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
    setFacilitySelection(null)
    clearRoute()
    onAirport(id)
    setTerminal('')
    setFloor('')
    setLocationHint(null)
    setDraft((current) => ({ ...current, start: null, destination: null, confirmedScreened: false }))
  }

  function changeTerminal(id) {
    setFacilitySelection(null)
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
    setFacilitySelection(null)
    clearRoute()
    const controller = new AbortController()
    pendingRoute.current = controller
    setResult({ status: 'loading' })
    try {
      const nextRoute = await airportApi.route(airportKey, {
        start_node_id: draft.start.node.id,
        destination_node_id: draft.destination.node.id,
        preference: draft.preference,
        simulation: simulationFor(draft),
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
    setFacilitySelection(null)
    setTerminal(node.terminal_id)
    setFloor(node.floor_id)
  }

  function chooseStep(index) {
    const instruction = route?.instructions[index]
    if (!instruction) return
    setStep(index)
    showRouteFloor(route.nodes[instruction.node_index])
  }

  function changeFloor(id) {
    setFacilitySelection(null)
    setFloor(id)
  }

  function dismissFacility() {
    const id = selectedFacility?.key
    setFacilitySelection(null)
    if (id) requestAnimationFrame(() => {
      const trigger = document.querySelector(`[data-map-facility="${CSS.escape(id)}"]`) ?? document.querySelector('.map-canvas')
      trigger?.focus({ preventScroll: true })
    })
  }

  function planFromFacility(field) {
    if (!selectedFacility) return
    setFacilitySelection(null)
    if (draft[field]?.key !== selectedFacility.key) {
      if (field === 'start') setStart(selectedFacility)
      else updateDraft({ destination: selectedFacility })
    }
    requestAnimationFrame(() => {
      const collapsed = document.querySelector('.planner[data-expanded="false"] .mobile-toggle')
      if (collapsed?.getClientRects().length) collapsed.click()
      requestAnimationFrame(() => document.getElementById(`${field}-node`)?.focus())
    })
  }

  const mapNotice = floor?.verification_status === 'illustrative' ? floor.label : ''
  if (handoff) return <p role="status">Loading the selected route locations…</p>
  return <>
      {handoffError && <p className="status-error" role="alert">{handoffError}</p>}
      <AirportSelectors airports={airports} terminals={terminals} floors={floors}
        airport={airportKey ?? ''} terminal={terminalKey ?? ''} floor={floorKey ?? ''}
        onAirport={changeAirport} onTerminal={changeTerminal} onFloor={changeFloor} />
      {mapNotice && <p className="map-notice">{mapNotice}</p>}
      <div className="navigation-grid" data-facility-open={Boolean(selectedFacility)}>
        <NavigationPlanner key={JSON.stringify([airportKey, terminalKey])} options={options} draft={draft}
          onStart={setStart} onDestination={(destination) => updateDraft({ destination })}
          onSwap={() => { setLocationHint(null); updateDraft({ start: draft.destination, destination: draft.start, confirmedScreened: false }) }}
          onChange={updateDraft} onFind={findRoute} onClear={clearRoute} canFind={canFind} result={result}
          locationHint={locationHint} stepFreeUnavailable={stepFreeUnavailable}
          onLocate={async () => setLocationHint(await suggestStartingNode({ calibration: floor?.calibration_json }))}
          onOpenLocation={() => document.getElementById('start-node-search')?.focus()} />
        {graph.data && floor ? <IndoorMap graph={graph.data} options={options} floor={floor} route={route}
          airportId={airportKey} terminalId={terminalKey}
          step={step} start={draft.start} destination={draft.destination} selectedKey={selectedFacility?.key}
          onSelectFacility={selectFacility} onResetSelection={() => setFacilitySelection(null)} />
          : <section className="panel map-placeholder" aria-label="Indoor map">
            <h2>Indoor map</h2>
            {graph.status === 'idle' ? <p className="muted">Select an airport, terminal and floor to open the map.</p>
              : <StatusMessage resource={graph} loading="Loading map…" />}
          </section>}
        <RouteDirections route={route} selectedStep={step} onStep={chooseStep} draft={draft} mapNotice={mapNotice}
          terminalNames={Object.fromEntries((terminals.data ?? []).map((item) => [item.id, item.name]))} />
        {selectedFacility && <FacilityDetailsPanel key={selectedFacility.key} facility={{
          id: selectedFacility.key, categoryId: selectedFacility.categoryId, name: selectedFacility.label,
          category: selectedFacility.category, description: selectedFacility.description, airportId: airportKey,
          airportName: airport?.name, terminalName: terminal.name, floorLevel: floor.level, floorName: floor.label,
          accessZone: selectedFacility.node.access_zone, verification: selectedFacility.verification,
        }} onClose={dismissFacility} onNavigate={() => planFromFacility('destination')}
          onSetStart={() => planFromFacility('start')} />}
      </div>
  </>
}
