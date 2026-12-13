// Original line pictograms drawn on a shared 24 × 24 grid.
const entries = {
  entrance: ['Access', 'wayfinding', 'M3 4h9v16H3 M7 12h13m-4-4 4 4-4 4', true],
  exit: ['Access', 'wayfinding', 'M13 4h8v16h-8V4 M16 12H3m4-4-4 4 4 4', true],
  'check-in': ['Access', 'wayfinding', 'M4 20v-9h16v9 M4 15h16 M8 11V8h8v3 M10 8V5h4v3', true],
  'security-checkpoint': ['Access', 'security', 'M12 3 4 6v5c0 5 4 8 8 10 4-2 8-5 8-10V6z M8 12l3 3 5-6', true],
  'boarding-gate': ['Access', 'boarding', 'M3 12h7l5-8h3l-3 8h5a1.5 1.5 0 0 1 0 3h-5l3 5h-3l-5-5H6z', true],
  'washroom-men': ['Washrooms', 'water', 'M14 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M7 15v-4l2-2h6l2 2v4 M10 13v8m4-8v8'],
  'washroom-women': ['Washrooms', 'water', 'M14 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M10 9h4l3 8H7z M10 17v4m4-4v4'],
  'washroom-accessible': ['Washrooms', 'water', 'M13 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M10 9v6h6l3 5 2-1 M7 12a5 5 0 1 0 7 7'],
  cafe: ['Food and shops', 'dining', 'M4 8h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z M16 9h2a2 2 0 0 1 0 4h-2 M3 21h16 M8 3v2m5-2v2'],
  restaurant: ['Food and shops', 'dining', 'M5 3v6a3 3 0 0 0 6 0V3 M8 3v18 M17 3c-3 3-3 8 0 10h2V3z M19 13v8'],
  'food-court': ['Food and shops', 'dining', 'M3 18h18 M5 15a7 7 0 0 1 14 0z M12 6V4 M6 21h12'],
  bookshop: ['Food and shops', 'shopping', 'M12 6c-3-2-6-2-9-1v13c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1z M12 6v13'],
  retail: ['Food and shops', 'shopping', 'M5 8h14l2 13H3z M9 9V6a3 3 0 0 1 6 0v3'],
  'duty-free': ['Food and shops', 'shopping', 'M4 4h8l8 8-8 8-8-8z M8 8h.01 M12 15l4-4'],
  charging: ['Amenities', 'utilities', 'M13 3 5 13h6l-1 8 9-11h-7z'],
  'drinking-water': ['Amenities', 'water', 'M12 3c4 6 7 9 7 12a7 7 0 0 1-14 0c0-3 3-6 7-12z M8 15a4 4 0 0 0 4 4'],
  lounge: ['Amenities', 'neutral', 'M5 13V9a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4 M3 12h4v4h10v-4h4v7H3z M5 19v2m14-2v2'],
  seating: ['Amenities', 'neutral', 'M5 5h14v9H5z M3 14h18v3H3z M6 17v4m12-4v4'],
  'baby-care': ['Amenities', 'neutral', 'M12 6c0-2 3-3 4-1 M5 11a7 7 0 0 1 14 0c3 0 3 5 0 5a7 7 0 0 1-14 0c-3 0-3-5 0-5z M9 12h.01m6 0h.01 M10 16q2 2 4 0'],
  information: ['Assistance', 'wayfinding', 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M12 11v6 M12 7h.01', true],
  'lost-and-found': ['Assistance', 'wayfinding', 'M4 8h14v12H4z M8 8V5h6v3 M8 13a2 2 0 1 1 4 0c0 1-2 1-2 2 M10 17h.01'],
  'first-aid': ['Assistance', 'medical', 'M4 5h16v14H4z M12 8v8m-4-4h8', true],
  pharmacy: ['Assistance', 'medical', 'M5 19a4 4 0 0 1 0-6l8-8a4 4 0 0 1 6 6l-8 8a4 4 0 0 1-6 0z M9 9l6 6'],
  atm: ['Assistance', 'utilities', 'M3 5h18v12H3z M7 9h10 M8 14h8v7H8z M10 17h4'],
  'currency-exchange': ['Assistance', 'utilities', 'M4 8h15m-4-4 4 4-4 4 M20 16H5m4-4-4 4 4 4'],
  elevator: ['Floor access', 'vertical', 'M5 3h14v18H5z M9 13V7m-2 2 2-2 2 2 M15 11v6m-2-2 2 2 2-2'],
  escalator: ['Floor access', 'vertical', 'M3 16h5L17 7h4v4h-3l-9 9H3z M9 12V8m0-3h.01'],
  stairs: ['Floor access', 'vertical', 'M3 20h6v-5h5v-5h5V5h2 M3 16l9-9m-4 0h4v4'],
}

export const facilityGroups = [...new Set(Object.values(entries).map(([group]) => group)), 'Other facilities']
export const facilityIconIds = Object.keys(entries)
export const legendCategories = [
  ['boarding-gate', 'Boarding'], ['cafe', 'Dining'], ['retail', 'Shopping'],
  ['washroom-men', 'Washrooms and water'], ['charging', 'Power and banking'],
  ['information', 'Access and assistance'], ['first-aid', 'Medical'],
  ['security-checkpoint', 'Simulated screening'], ['elevator', 'Floor access'], ['seating', 'Amenities'],
]

export function facilityIcon(category) {
  const [group, tone, path, prominent = false] = Object.hasOwn(entries, category)
    ? entries[category]
    : ['Other facilities', 'neutral', 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M12 12h.01']
  return { group, tone, path, prominent }
}

const svgNamespace = 'http://www.w3.org/2000/svg'
export function createFacilityPictogram(path) {
  const svg = document.createElementNS(svgNamespace, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  const figure = document.createElementNS(svgNamespace, 'path')
  figure.setAttribute('d', path)
  svg.append(figure)
  return svg
}
