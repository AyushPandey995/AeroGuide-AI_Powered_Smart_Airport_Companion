export const floorBounds = [[0, 0], [600, 1000]]

// SVG y grows downwards. Leaflet's first CRS.Simple coordinate grows upwards.
export const toMapPoint = ({ x, y }) => [600 * (1 - y), 1000 * x]

const categoryGroups = [
  ['Access', '↗', ['entrance', 'exit', 'check-in', 'security-checkpoint', 'boarding-gate']],
  ['Washrooms', 'WC', ['washroom-men', 'washroom-women', 'washroom-accessible']],
  ['Food and shops', 'F', ['cafe', 'restaurant', 'food-court', 'bookshop', 'retail', 'duty-free']],
  ['Amenities', '+', ['charging', 'drinking-water', 'lounge', 'seating', 'baby-care']],
  ['Assistance', 'i', ['information', 'lost-and-found', 'first-aid', 'pharmacy', 'atm', 'currency-exchange']],
  ['Floor access', '↕', ['elevator', 'escalator', 'stairs']],
]
const navigationSymbols = { entrance: '↗', exit: '↘', 'security-checkpoint': '✓', 'boarding-gate': 'G' }
export const facilityGroups = [...categoryGroups.map(([group]) => group), 'Other facilities']
export const prominentCategory = (category) => Object.hasOwn(navigationSymbols, category)

export function facilityPresentation(category) {
  const [group, symbol] = categoryGroups.find(([, , categories]) => categories.includes(category)) ?? ['Other facilities', '•']
  return { group, symbol: navigationSymbols[category] ?? symbol }
}

export function passengerLocations({ nodes, facilities }) {
  const byId = new Map(nodes.filter((node) => node.access_zone !== 'restricted').map((node) => [node.id, node]))
  const entries = facilities.filter((facility) => byId.has(facility.node_id) && facility.access_zone !== 'restricted')
    .map((facility) => ({
      key: facility.id, label: facility.name, category: facility.category_name || facility.category_id,
      categoryId: facility.category_id, description: facility.description, node: byId.get(facility.node_id),
      verification: facility.verification_status,
    }))
  const facilityNodes = new Set(entries.map((entry) => entry.node.id))
  return [...entries, ...Array.from(byId.values()).filter((node) => !facilityNodes.has(node.id))
    .map((node) => ({ key: node.id, label: node.label || 'Map point', node }))]
}

export function floorRouteSegments(route, floorId) {
  if (!route) return []
  const nodes = new Map(route.nodes.filter((node) => node.access_zone !== 'restricted').map((node) => [node.id, node]))
  return route.edges.flatMap((edge, index) => {
    const start = nodes.get(edge.from_node_id)
    const end = nodes.get(edge.to_node_id)
    if (!start || !end) return []
    if (start.floor_id === floorId && end.floor_id === floorId) return [{ edge, index, points: [start, end] }]
    const landing = start.floor_id === floorId ? start : end.floor_id === floorId ? end : null
    return landing ? [{ edge, index, points: [landing] }] : []
  })
}
