import { photoCredits } from './photoCredits.js'

export const ratingLabel = 'Illustrative rating'
export const menuNotice = 'Sample menu and prices — for academic demonstration only.'
export const maxFacilityPhotos = 2

const categories = {
  entrance: { description: 'A passenger entry point shown on the demonstration map.' },
  exit: { description: 'A passenger exit point shown on the demonstration map.' },
  'check-in': { description: 'A demonstration landmark for the passenger check-in area.' },
  'security-checkpoint': { description: 'A checkpoint used by AeroGuide to model a simulated screening transition.' },
  'boarding-gate': { description: 'A sample boarding-gate landmark for route planning.' },
  'washroom-men': { description: 'A men’s washroom landmark on the demonstration map.' },
  'washroom-women': { description: 'A women’s washroom landmark on the demonstration map.' },
  'washroom-accessible': { description: 'A washroom listed under the accessible category in the demonstration. Physical accessibility has not been verified.' },
  cafe: { description: 'A sample café location with an illustrative coffee and snack menu.' },
  restaurant: { description: 'A sample restaurant location with a demonstration meal menu.' },
  'food-court': { description: 'A sample shared dining area with an example food option.' },
  bookshop: { description: 'A sample bookshop illustrating books, magazines and travel reading.' },
  retail: { description: 'A sample retail landmark for travel accessories and everyday goods.' },
  'duty-free': { description: 'A sample shop illustrating duty-free product categories such as gifts and fragrances.' },
  charging: { description: 'A location labelled as a charging point in the demonstration.' },
  'drinking-water': { description: 'A drinking-water landmark on the demonstration map.' },
  lounge: { description: 'A sample lounge landmark. Seating and quiet waiting are illustrative amenities. Lounge services and entry terms are unverified.' },
  seating: { description: 'A passenger seating landmark on the demonstration map.' },
  'baby-care': { description: 'A baby care room landmark shown in the demonstration.' },
  information: { description: 'An information desk landmark for practising routes to passenger assistance.' },
  'lost-and-found': { description: 'A lost-and-found counter landmark on the demonstration map.' },
  'first-aid': { description: 'A first-aid landmark on the demonstration map. For urgent help, follow local airport instructions.' },
  pharmacy: { description: 'A pharmacy landmark shown in the demonstration.' },
  atm: { description: 'A cash-machine landmark without a verified operator or service listing.' },
  'currency-exchange': { description: 'A currency exchange landmark on the demonstration map.' },
  elevator: { description: 'An elevator landing shown as a landmark. Floor connections depend on the selected map.' },
  escalator: { description: 'An escalator landing shown as a landmark. Floor connections depend on the selected map.' },
  stairs: { description: 'A stair landing shown as a landmark. Floor connections depend on the selected map.' },
}

const items = {
  cappuccino: ['Cappuccino', 'Espresso with steamed milk and foam.', 'M4 9h12v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z M16 10h2a2 2 0 0 1 0 4h-2 M4 21h15 M7 6q2-5 5 0m0 0q2-5 5 0'],
  espresso: ['Espresso', 'A small serving of concentrated coffee.', 'M6 10h9v4a4 4 0 0 1-4 4H9a3 3 0 0 1-3-3z M15 11h2a2 2 0 0 1 0 4h-2 M4 20h15 M10 7V4'],
  'grilled-cheese': ['Grilled cheese sandwich', 'Toasted bread with melted cheese.', 'M3 16 16 4l5 12-3 4H6z M3 16h18 M8 13l7-7'],
  'chocolate-muffin': ['Chocolate muffin', 'A soft chocolate sponge muffin.', 'M4 11a4 4 0 0 1 4-4 4 4 0 0 1 8 0 4 4 0 0 1 4 4v2H4z M6 13l2 7h8l2-7m-8 2 1 3m3-3-1 3'],
  croissant: ['Croissant', 'A buttery, flaky pastry.', 'M3 18q-1-8 5-11l4-2 4 2q6 3 5 11l-5-3-4 1-4-1z M8 7l1 7m7-7-1 7m-3-8v7'],
  'paneer-butter-masala': ['Paneer butter masala', 'Paneer in a buttery tomato sauce.', 'M3 12h18q-1 8-9 8t-9-8z M6 12V8h5v4m3 0V6h4v6'],
  'vegetable-biryani': ['Vegetable biryani', 'Spiced rice with mixed vegetables.', 'M3 12h18q-1 8-9 8t-9-8z M6 11q2-4 4-2 3-6 6-1 2-1 3 3 M10 16h.01m4 0h.01'],
  'dal-tadka': ['Dal tadka', 'Lentils finished with tempered spices.', 'M3 12h18q-1 8-9 8t-9-8z M8 8h.01m4-3h.01m4 3h.01'],
  'butter-naan': ['Butter naan', 'Tandoor-baked flatbread brushed with butter.', 'M4 17Q6 7 15 5q6 2 5 8-3 7-12 7-4 0-4-3z M9 14h.01m6-4h.01m1 6h.01'],
  'gulab-jamun': ['Gulab jamun', 'Fried milk-solid dumplings soaked in syrup.', 'M3 14h18q-1 6-9 6t-9-6z M5 14a4 4 0 0 1 7-4 4 4 0 0 1 7 4'],
  'vegetable-rice': ['Vegetable rice', 'Rice mixed with vegetables.', 'M3 12h18q-1 8-9 8t-9-8z M6 11q2-4 4-2 3-6 6-1 2-1 3 3 M10 16h.01m4 0h.01'],
}

function sampleMenu(prices) {
  return Object.entries(prices).map(([id, price]) => ({
    id, name: items[id][0], description: items[id][1], illustrationPath: items[id][2], price,
  }))
}

const bomPrefix = 'bom-t2-l4-demo-facility-'
const bomFacilityPhotos = {
  'terminal-entrance': ['entrance-a', 'entrance-b'],
  'terminal-exit': ['exit-a'],
  'check-in': ['check-in-a', 'check-in-b'],
  'security-checkpoint': ['security-a', 'security-b'],
  'boarding-gate-osaka': ['gate-a', 'gate-b'],
  'boarding-gate-muan': ['gate-c', 'gate-d'],
  'boarding-gate-nadi': ['gate-e', 'gate-f'],
  washroom: ['washroom-men-a', 'washroom-men-b'],
  'washroom-women': ['washroom-women-a', 'washroom-women-b'],
  'washroom-accessible': ['washroom-accessible-a', 'washroom-accessible-b'],
  'cafe-interior': ['cafe-west'],
  'restaurant-seating': ['restaurant-a'],
  'food-court': ['food-court-a'],
  bookshop: ['bookshop-a'],
  'retail-shop': ['retail-a'],
  'duty-free-shop': ['duty-free-a'],
  'charging-station': ['charging-west', 'charging-east'],
  'drinking-water': ['water-a'],
  'premium-lounge': ['lounge-a'],
  'departure-lounge': ['seating-west'],
  'public-seating-b': ['seating-east'],
  'baby-care': ['baby-care-a'],
  'information-desk': ['information-west'],
  'lost-and-found': ['lost-and-found-a'],
  'first-aid-room': ['first-aid-a'],
  pharmacy: ['pharmacy-a'],
  atm: ['atm-a'],
  'currency-exchange': ['currency-a'],
  elevator: ['elevator-landing'],
  escalator: ['escalator-landing'],
  stairs: ['stairs-landing'],
}

const cafeMenu = sampleMenu({ cappuccino: 180, espresso: 120, 'grilled-cheese': 210, 'chocolate-muffin': 130, croissant: 150 })
const restaurantMenu = sampleMenu({ 'paneer-butter-masala': 320, 'vegetable-biryani': 290, 'dal-tadka': 240, 'butter-naan': 90, 'gulab-jamun': 140 })
const foodCourtMenu = { menu: sampleMenu({ 'vegetable-rice': 290 }), menuTitle: 'Example food option' }

const bomCommercialDetails = {
  'cafe-west': { rating: 4.2, menu: cafeMenu },
  'restaurant-a': { rating: 4.3, menu: restaurantMenu },
  'food-court-a': { rating: 4.0, ...foodCourtMenu },
  'bookshop-a': { rating: 4.1 },
  'retail-a': { rating: 4.0 },
  'duty-free-a': { rating: 4.2 },
  'lounge-a': { rating: 4.4 },
}

const delFacilityPhotos = {
  'terminal-entrance': ['entrance-west', 'entrance-east'],
  'check-in': ['check-in-west', 'check-in-east'],
  'security-checkpoint': ['security-west', 'security-east'],
  'boarding-gate-osaka': ['gate-w1', 'gate-w2'],
  'boarding-gate-muan': ['gate-w3', 'gate-e1'],
  'boarding-gate-nadi': ['gate-e2', 'gate-e3'],
  washroom: ['washroom-men'],
  'washroom-women': ['washroom-women'],
  'washroom-accessible': ['washroom-accessible'],
  'charging-station': ['west-charge', 'landside-charging'],
  'drinking-water': ['water-public', 'water-east'],
  'departure-lounge': ['west-seating', 'public-seating'],
  'public-seating-b': ['east-seating'],
  'baby-care': ['baby-care'],
  'premium-lounge': ['lounge'],
  'cafe-interior': ['cafe'],
  'restaurant-seating': ['restaurant'],
  'food-court': ['food-court'],
  bookshop: ['bookshop'],
  'retail-shop': ['retail'],
  'duty-free-shop': ['duty-free'],
  'information-desk': ['information'],
  'lost-and-found': ['lost-property'],
  'first-aid-room': ['first-aid'],
  pharmacy: ['pharmacy'],
  atm: ['atm'],
  'currency-exchange': ['currency'],
}

const delCommercialDetails = {
  cafe: { rating: 4.1, menu: cafeMenu },
  restaurant: { rating: 4.4, menu: restaurantMenu },
  'food-court': { rating: 4.0, ...foodCourtMenu },
  bookshop: { rating: 4.2 },
  retail: { rating: 4.1 },
  'duty-free': { rating: 4.2 },
  lounge: { rating: 4.3 },
}

function buildCatalogue(prefix, photoGroups, commercialDetails) {
  return Object.fromEntries(Object.entries(photoGroups).flatMap(([photo, ids]) =>
    ids.map((id) => [prefix + id, { ...commercialDetails[id], images: [photo] }])))
}

const airportCatalogues = {
  bom: buildCatalogue(bomPrefix, bomFacilityPhotos, bomCommercialDetails),
  del: buildCatalogue('del-t3-departures-facility-', delFacilityPhotos, delCommercialDetails),
}

const own = (object, key) => object && Object.hasOwn(object, key) ? object[key] : undefined
export const validRating = (value) => Number.isFinite(value) && value >= 1 && value <= 5
export const fallbackAlt = (category) => `${category || 'Facility'} category illustration`

function presentationImage(id, category) {
  const photo = own(photoCredits, id)
  return photo ? { ...photo, id } : { alt: fallbackAlt(category) }
}

export function facilityInformation({ airportId, id, categoryId, category, description }) {
  const defaults = own(categories, categoryId)
  const override = own(own(airportCatalogues, airportId), id)
  const imageIds = (override?.images ?? defaults?.images ?? []).slice(0, maxFacilityPhotos)
  const rating = validRating(override?.rating) ? { value: override.rating, label: ratingLabel } : null
  return {
    description: override?.description ?? defaults?.description ?? (description?.trim() || 'A facility landmark on the demonstration map.'),
    images: (imageIds.length ? imageIds : [null]).map((photoId) => presentationImage(photoId, category)),
    rating,
    menu: override?.menu?.map((item) => {
      const photo = own(photoCredits, item.id)
      const image = photo ? { ...photo, id: item.id }
        : { alt: `Illustration of ${item.name.toLowerCase()}` }
      return { ...item, image: { ...image, pathData: item.illustrationPath } }
    }) ?? [],
    menuTitle: override?.menuTitle ?? 'Sample menu',
  }
}
