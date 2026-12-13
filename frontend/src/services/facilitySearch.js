export const emptySearch = { status: 'idle', results: [], nextOffset: 0 }

export const quickFacilityGroups = [
  { name: 'Washrooms', icon: 'washroom', ids: ['washroom-men', 'washroom-women', 'washroom-accessible'] },
  { name: 'Charging stations', icon: 'charging', ids: ['charging'] },
  { name: 'Food and drinks', icon: 'food', ids: ['cafe', 'restaurant', 'food-court', 'drinking-water'] },
  { name: 'Shopping', icon: 'shopping', ids: ['bookshop', 'retail', 'duty-free'] },
  { name: 'Banking', icon: 'banking', ids: ['atm', 'currency-exchange'] },
  { name: 'Medical assistance', icon: 'medical', ids: ['first-aid', 'pharmacy'] },
  { name: 'Information and assistance', icon: 'information', ids: ['information', 'lost-and-found'] },
  { name: 'Amenities', icon: 'amenities', ids: ['lounge', 'seating', 'baby-care'] },
]

export function groupFacilityCategories(categories) {
  return categories.map((category) => ({
    ...category, group: quickFacilityGroups.find(({ ids }) => ids.includes(category.id))?.name,
  }))
}

export function matchingLocations(choices, filter) {
  const words = filter.toLowerCase().trim().split(/\s+/)
  return choices.filter(({ label, category }) =>
    words.every((word) => `${label} ${category || ''}`.toLowerCase().includes(word)))
}

export function nextLocationIndex(index, direction, count) {
  if (!count) return -1
  if (index < 0) return direction > 0 ? 0 : count - 1
  return (index + direction + count) % count
}

export function sameChoice(left, right) {
  return left?.kind === right?.kind && left?.id === right?.id
}

export function categoryIds(choice, categories) {
  if (!choice) return []
  return categories.filter((category) => choice.kind === 'category'
    ? category.id === choice.id : category.group === choice.id).map((category) => category.id)
}

export function simulationFor(draft) {
  return {
    eligibility: draft.eligibility,
    initial_screening_state: draft.eligibility === 'eligible_departure' && draft.confirmedScreened &&
      draft.start?.node.access_zone === 'screened' ? 'screened' : 'unscreened',
  }
}

export function simulationLabel(simulation) {
  const eligible = simulation.eligibility === 'eligible_departure'
  return `${eligible ? 'Eligible departure' : 'Landside only'} · ${simulation.initial_screening_state === 'screened'
    ? 'Screened' : 'Unscreened'}`
}

export function validStartingLocation(draft) {
  const node = draft.start?.node
  return node?.access_zone === 'landside' ||
    (node?.access_zone === 'screened' && simulationFor(draft).initial_screening_state === 'screened')
}

export function searchReducer(current, action) {
  if (action.type === 'clear') return emptySearch
  if (action.type === 'start') {
    return { ...(action.offset ? current : emptySearch), status: 'loading', token: action.token, offset: action.offset }
  }
  if (current.token !== action.token) return current
  if (action.type === 'error') return { ...current, status: 'error', error: action.error }
  const page = action.page
  const byId = new Map(current.results.map((item) => [item.facility_id, item]))
  for (const item of page.results) {
    if (!byId.has(item.facility_id)) byId.set(item.facility_id, item)
  }
  return { status: 'ready', results: [...byId.values()], warnings: [...new Set([...(current.warnings ?? []), ...page.warnings])],
    outcome: page.outcome, total: page.total_reachable, hasMore: page.has_more, nextOffset: page.offset + page.limit }
}

export function formatFacilityTime(seconds) {
  if (seconds === 0) return 'Already here'
  if (seconds < 60) return `${seconds} sec estimated`
  const remaining = seconds % 60
  return `${Math.floor(seconds / 60)} min${remaining ? ` ${remaining} sec` : ''} estimated`
}

export const outcomeHeading = {
  no_matching_facilities: 'No matching facilities',
  no_reachable_facilities: 'No reachable facilities found',
}

export function buildHandoff(airportId, start, terminalId, facility, preference, simulation) {
  return {
    airportId, start: { nodeId: start.node.id, terminalId, floorId: start.node.floor_id, choiceId: start.key },
    destination: { nodeId: facility.node_id, terminalId: facility.terminal_id, floorId: facility.floor_id,
      choiceId: facility.facility_id },
    preference, simulation,
  }
}
