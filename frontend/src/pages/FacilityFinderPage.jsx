import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import AirportSelectors from '../components/AirportSelectors.jsx'
import FacilityDetailsPanel from '../components/FacilityDetailsPanel.jsx'
import FacilityResults from '../components/FacilityResults.jsx'
import FacilitySearchForm from '../components/FacilitySearchForm.jsx'
import { passengerLocations } from '../components/map/schematic.js'
import { airportApi } from '../services/airportApi.js'
import {
  buildHandoff, categoryIds, emptySearch, groupFacilityCategories, searchReducer, simulationFor, validStartingLocation,
} from '../services/facilitySearch.js'
import { suggestStartingNode } from '../services/location.js'
import { useAirportFloor } from '../services/useAirportFloor.js'
import { useResource } from '../services/useResource.js'

const initialDraft = {
  start: null, choice: null, destinationTerminal: '', destinationFloor: '',
  preference: 'fastest', eligibility: 'landside_only', confirmedScreened: false,
}

export default function FacilityFinderPage({ airports, airport, onAirport, onNavigate, positioning }) {
  const [terminalId, setTerminal] = useState('')
  const [floorId, setFloor] = useState('')
  const [draft, setDraft] = useState(initialDraft)
  const [query, setQuery] = useState('')
  const [locationHint, setLocationHint] = useState(null)
  const [search, dispatch] = useReducer(searchReducer, emptySearch)
  const [details, setDetails] = useState(null)
  const pending = useRef(null)
  const positionRequest = useRef(null)
  const airportKey = airport?.id
  const { terminals, terminal, floors, floor } = useAirportFloor(airportKey, terminalId, floorId)
  const terminalKey = terminal?.id
  const floorKey = floor?.id
  const locationKey = floorKey && JSON.stringify([airportKey, terminalKey, floorKey])
  const destinationTerminal = draft.destinationTerminal
  const selected = details?.scope === locationKey
    ? search.results.find((item) => item.facility_id === details?.id)
    : null

  const loadLocations = useCallback(async (signal) => {
    const [nodes, facilities, edges] = await Promise.all([
      airportApi.nodes(airportKey, terminalKey, floorKey, signal),
      airportApi.facilities(airportKey, terminalKey, floorKey, signal),
      airportApi.edges(airportKey, terminalKey, floorKey, signal),
    ])
    return { nodes, facilities, edges }
  }, [airportKey, terminalKey, floorKey])
  const locations = useResource(locationKey, loadLocations)
  const choices = useMemo(() => locations.data ? passengerLocations(locations.data) : [], [locations.data])
  const loadCategories = useCallback((signal) => airportApi.facilityCategories(airportKey, signal), [airportKey])
  const categoryResource = useResource(airportKey, loadCategories)
  const categories = groupFacilityCategories(categoryResource.data ?? [])
  const loadDestinationFloors = useCallback((signal) => airportApi.floors(airportKey, destinationTerminal, signal),
    [airportKey, destinationTerminal])
  const destinationFloors = useResource(destinationTerminal && JSON.stringify([airportKey, destinationTerminal]),
    loadDestinationFloors)

  const selectedCategories = categoryIds(draft.choice, categories)
  const simulation = simulationFor(draft)
  const canSearch = Boolean(airportKey && terminalKey && floorKey && choices.some((option) => option.key === draft.start?.key) &&
    validStartingLocation(draft) && selectedCategories.length)
  const unknownAccessibility = terminals.data?.length === 1 && floors.data?.length === 1 && locations.data?.edges.length &&
    locations.data.edges.every((edge) => edge.step_free_status === 'unknown')

  useEffect(() => () => {
    pending.current?.abort()
    pending.current = null
    positionRequest.current = null
  }, [])

  function invalidate() {
    setDetails(null)
    pending.current?.abort()
    pending.current = null
    dispatch({ type: 'clear' })
  }

  function changeDraft(changes) {
    invalidate()
    if ('start' in changes) {
      positionRequest.current = null
      setLocationHint(null)
    }
    setDraft((current) => ({ ...current, ...changes }))
  }

  function changeAirport(id) {
    invalidate()
    positionRequest.current = null
    onAirport(id)
    setTerminal('')
    setFloor('')
    setQuery('')
    setLocationHint(null)
    setDraft((current) => ({ ...initialDraft, eligibility: current.eligibility, preference: current.preference }))
  }

  function changeTerminal(id) {
    changeDraft({ start: null, confirmedScreened: false })
    setTerminal(id)
    setFloor('')
  }

  function changeFloor(id) {
    changeDraft({ start: null, confirmedScreened: false })
    setFloor(id)
  }

  async function locate() {
    const request = {}
    positionRequest.current = request
    const proposal = await suggestStartingNode({ calibration: floor?.calibration_json, positioning })
    if (positionRequest.current !== request) return
    const choice = choices.find(({ node }) => node.id === proposal.node?.id)
    setLocationHint(proposal.node && !choice
      ? { message: 'Choose a starting location on this floor manually.' }
      : { message: proposal.message, choice })
  }

  async function submit(offset = 0) {
    if (!canSearch || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    dispatch({ type: 'start', token: controller, offset })
    try {
      const page = await airportApi.nearestFacilities(airportKey, {
        start_node_id: draft.start.node.id,
        category_ids: selectedCategories,
        destination_scope: {
          terminal_id: destinationTerminal || null, floor_id: draft.destinationFloor || null,
        },
        preference: draft.preference, simulation, offset,
      }, controller.signal)
      if (pending.current === controller) dispatch({ type: 'success', token: controller, page })
    } catch (error) {
      if (pending.current === controller) dispatch({ type: 'error', token: controller, error })
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }

  function openResult(item) {
    if (!canSearch || pending.current || !search.results.includes(item)) return
    setDetails(null)
    onNavigate(buildHandoff(airportKey, draft.start, terminalKey, item, draft.preference, simulation))
  }

  function closeDetails() {
    const opener = details?.opener
    setDetails(null)
    if (opener?.isConnected) requestAnimationFrame(() => opener.focus({ preventScroll: true }))
  }

  return <>
    <h1 tabIndex={-1}>Find Facilities</h1>
    {floor?.verification_status === 'illustrative' && <p className="map-notice">{floor.label}</p>}
    <div className="facility-finder-grid">
      <FacilitySearchForm draft={draft} onChange={changeDraft} choices={{ key: locationKey, items: choices }}
        locations={locations} locationHint={locationHint} onLocate={locate}
        onConfirmLocation={() => changeDraft({ start: locationHint.choice, confirmedScreened: false })}
        categoryProps={{ resource: categoryResource, categories, choice: draft.choice, query, onQuery: setQuery,
          onChoose: (choice) => changeDraft({ choice }) }}
        terminals={terminals} destinationFloors={destinationFloors}
        simulation={simulation} canSearch={canSearch} pending={search.status === 'loading'} onSearch={() => submit()}
        unknownAccessibility={unknownAccessibility}
        airportSelectors={<AirportSelectors airports={airports} terminals={terminals} floors={floors}
          airport={airportKey ?? ''} terminal={terminalKey ?? ''} floor={floorKey ?? ''}
          onAirport={changeAirport} onTerminal={changeTerminal} onFloor={changeFloor} />} />
      <FacilityResults search={search} onMore={() => submit(search.nextOffset)}
        onRetry={() => submit(search.offset)} onNavigate={openResult}
        onDetails={(item, opener) => setDetails({ id: item.facility_id, scope: locationKey, opener })} />
    </div>
    {selected && <div className="finder-details-slot">
      <FacilityDetailsPanel key={selected.facility_id} facility={{
        id: selected.facility_id, name: selected.facility_name, categoryId: selected.category.id,
        category: selected.category.name, airportId: airportKey, airportName: airport?.name,
        terminalName: selected.terminal_name, floorLevel: selected.floor_level, floorName: selected.floor_label,
        checkpointRequired: selected.checkpoint_required, verification: selected.verification_status,
      }} onClose={closeDetails} onNavigate={() => openResult(selected)} canNavigate={canSearch && search.status === 'ready'} />
    </div>}
  </>
}
