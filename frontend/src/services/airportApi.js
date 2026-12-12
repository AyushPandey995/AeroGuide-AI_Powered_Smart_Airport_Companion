const base = (import.meta.env?.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')
const airportPath = (airport) => `/api/airports/${encodeURIComponent(airport)}`
const terminalPath = (airport, terminal) => `${airportPath(airport)}/terminals/${encodeURIComponent(terminal)}`
const floorPath = (airport, terminal, floor) => `${terminalPath(airport, terminal)}/floors/${encodeURIComponent(floor)}`

const errors = {
  AIRPORT_NOT_FOUND: 'This airport is no longer available. Refresh the airport list.',
  NODE_NOT_FOUND: 'A selected location is no longer available. Choose it again.',
  SCREENED_ACCESS_REQUIRED: 'This destination requires the eligible departing passenger simulation.',
  INVALID_REQUEST: 'Check the selected locations and routing preferences.',
  INVALID_SCREENING_STATE: 'Check the start location and simulated screening confirmation.',
  NO_ROUTE: 'No permitted route connects these locations in that direction.',
  NO_ROUTE_FOR_PREFERENCE: 'No permitted step-free route connects these locations.',
  DISTANCE_UNAVAILABLE: 'Shortest-distance routing is unavailable for this demonstration.',
  ROUTING_UNAVAILABLE: 'Routing is temporarily unavailable. Try again.',
}

async function request(path, signal, payload) {
  let response
  try {
    response = await fetch(base + path, {
      signal,
      ...(payload && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Cannot reach the local AeroGuide API. Check that the backend is running.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) {
    throw new Error(errors[data?.error?.code] ?? 'The requested data could not be loaded. Try again.')
  }
  return data
}

export const airportApi = {
  health: (signal) => request('/api/health', signal),
  airports: (signal) => request('/api/airports', signal),
  terminals: (airport, signal) => request(`${airportPath(airport)}/terminals`, signal),
  floors: (airport, terminal, signal) => request(`${terminalPath(airport, terminal)}/floors`, signal),
  nodes: (airport, terminal, floor, signal) => request(`${floorPath(airport, terminal, floor)}/navigation-nodes`, signal),
  edges: (airport, terminal, floor, signal) => request(`${floorPath(airport, terminal, floor)}/navigation-edges`, signal),
  facilities: (airport, terminal, floor, signal) => request(`${floorPath(airport, terminal, floor)}/facilities`, signal),
  route: (airport, payload, signal) => request(`${airportPath(airport)}/routes/calculate`, signal, payload),
}
