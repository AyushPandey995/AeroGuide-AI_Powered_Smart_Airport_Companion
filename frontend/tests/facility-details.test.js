import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { facilityInformation, fallbackAlt, maxFacilityPhotos, menuNotice, ratingLabel, validRating } from '../src/data/facilities/catalogue.js'
import { photoCredits } from '../src/data/facilities/photoCredits.js'

const dataset = JSON.parse(readFileSync(new URL('../../backend/app/data/airports/bom/dataset.json', import.meta.url), 'utf8'))
const assets = new URL('../src/assets/facilities/', import.meta.url)
const categories = new Map(dataset.facility_categories.map((category) => [category.id, category.name]))
const entries = dataset.facilities.map((facility) => ({
  id: facility.id, categoryId: facility.category_id, category: categories.get(facility.category_id), airportId: 'bom',
}))

test('all 41 Mumbai facilities across 28 categories have a description and an approved photograph with descriptive alt', () => {
  assert.equal(entries.length, 41)
  assert.equal(new Set(entries.map(({ categoryId }) => categoryId)).size, 28)
  for (const facility of entries) {
    const info = facilityInformation(facility)
    assert.ok(info.description.trim().length >= 12, facility.id)
    assert.ok(info.images.length > 0 && info.images.length <= maxFacilityPhotos, facility.id)
    for (const image of info.images) {
      assert.ok(image.alt.trim().split(/\s+/).length >= 3, facility.id)
      assert.ok(image.path, facility.id)
      assert.equal(image.status, 'representative')
      assert.equal(readFileSync(new URL(image.path, assets)).subarray(8, 12).toString(), 'WEBP')
    }
  }
})

test('unknown categories get a neutral fallback and Mumbai overrides are airport-scoped', () => {
  const fallback = facilityInformation({ airportId: 'future', id: '__proto__', categoryId: '__proto__' })
  assert.match(fallback.description, /facility landmark/)
  assert.deepEqual(fallback.images, [{ alt: fallbackAlt() }])
  const cafe = entries.find(({ categoryId }) => categoryId === 'cafe')
  assert.equal(facilityInformation(cafe).rating.value, 4.2)
  const otherAirport = facilityInformation({ ...cafe, airportId: 'del' })
  assert.equal(otherAirport.rating, null)
  assert.deepEqual(otherAirport.menu, [])
  assert.deepEqual(otherAirport.images, [{ alt: fallbackAlt(cafe.category) }])
  assert.match(otherAirport.description, /sample café/)
})

test('local photographs match the approved inventory and preserve author, attribution and original licence', () => {
  const local = readdirSync(assets, { recursive: true }).map((name) => name.replaceAll('\\', '/'))
    .filter((name) => /\.[^/]+$/.test(name)).sort()
  assert.deepEqual(local, Object.values(photoCredits).map(({ path }) => path).sort())
  assert.deepEqual(Object.values(photoCredits).map(({ number }) => number).sort((a, b) => a - b),
    Array.from({ length: 42 }, (_, index) => index + 1))
  assert.equal(new Set(Object.values(photoCredits).map(({ sourceUrl }) => sourceUrl)).size, 42)
  for (const [id, photo] of Object.entries(photoCredits)) {
    assert.ok(photo.path.endsWith(`/${id}.webp`))
    assert.ok(photo.creator && photo.alt.trim().split(/\s+/).length >= 3 && photo.modifications)
    assert.equal(photo.status, 'representative')
    assert.equal(readFileSync(new URL(photo.path, assets)).subarray(8, 12).toString(), 'WEBP')
    assert.match(photo.sourceUrl, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/)
    if (photo.license === 'Public-domain release') {
      assert.equal(photo.licenseUrl, 'https://commons.wikimedia.org/wiki/Template:PD-self')
    } else {
      assert.match(photo.licenseUrl, /^https:\/\/creativecommons\.org\/(?:licenses\/by(?:-sa)?\/|publicdomain\/zero\/)[\d.]+\/$/)
    }
    assert.match(photo.accessed, /^\d{4}-\d{2}-\d{2}$/)
  }
  assert.equal(photoCredits['restaurant-seating'].license, 'CC BY 2.0')
  assert.ok(['departure-lounge', 'washroom', 'espresso', 'grilled-cheese', 'chocolate-muffin', 'croissant', 'vegetable-rice'].every((id) =>
    photoCredits[id].license === 'CC BY-SA 4.0' && photoCredits[id].licenseUrl === 'https://creativecommons.org/licenses/by-sa/4.0/'))
  assert.equal(photoCredits['duty-free-shop'].license, 'CC BY-SA 2.0')
  const retailPhoto = photoCredits['retail-shop']
  assert.equal(retailPhoto.number, 15)
  assert.equal(retailPhoto.sourceUrl, 'https://commons.wikimedia.org/wiki/File:Memories_%26_More%2C_Schiphol_%282022%29_01.jpg')
  assert.equal(retailPhoto.creator, 'Donald Trung Quoc Don (徵國單)')
  assert.equal(retailPhoto.licenseUrl, 'https://creativecommons.org/licenses/by-sa/4.0/')
  assert.match(retailPhoto.alt, /airport gift shop.*terminal concourse/)
  assert.equal(photoCredits['first-aid-room'].creator, 'Harrison Keely')
  assert.equal(photoCredits.atm.license, 'CC0 1.0')
  assert.match(photoCredits.atm.modifications, /donation box/)
  assert.match(photoCredits['lost-and-found'].modifications, /posted hours/)
  assert.match(photoCredits['currency-exchange'].modifications, /commission claim/)
  assert.equal(photoCredits['boarding-gate-muan'].creator, 'LERK')
  assert.equal(photoCredits['boarding-gate-muan'].creditTitle, 'Muan international airport boarding area gate 3 20190523 100724.jpg')
  assert.match(photoCredits['grilled-cheese'].modifications, /500 × 667 to 500 × 584/)
})

test('the eight retained photographs are byte-for-byte unchanged', () => {
  const originals = {
    'departure-lounge': '955a677e55d277f399c77fccc94c211c22167a01838568351d0ad2a3ad01f9b0',
    'restaurant-seating': '26b8a5223a4c910cd18a262b33c188668731e5c2e4fce18d86686d2d92cf8956',
    washroom: 'afa88558d544980897b4568f672bbd27d796a00b307b17b58ef54d47850affc9',
    espresso: 'b4e04f6dd0cdc0628b1e0c2c2d82732e4159a8e559d0fefa40a35691da7b9562',
    'grilled-cheese': '8c6d99bfcebabba1e7253a499f9ffac37b855a9fa0da5b3694c9fe1868ecc707',
    'chocolate-muffin': '76b4763e62efb2d1fff21f5e68a54dc25caeb301fc5f74e22b022ad094cb472b',
    croissant: 'c1a171c29c0a2e73e041aeef08cc65910419170ba3a4c2a9b11e4e1689c308c9',
    'vegetable-rice': '9b8008ac697ce7e91f23211cd753f6c386e44459248a82287a7d2305dee1b6c1',
  }
  for (const [id, digest] of Object.entries(originals)) {
    assert.equal(createHash('sha256').update(readFileSync(new URL(photoCredits[id].path, assets))).digest('hex'), digest, id)
  }
})

test('sample ratings are limited to the seven commercial facilities and always carry the illustrative label', () => {
  const ratings = entries.flatMap((entry) => facilityInformation(entry).rating ?? [])
  assert.deepEqual(ratings.map(({ value }) => value).sort(), [4, 4, 4.1, 4.2, 4.2, 4.3, 4.4])
  assert.ok(ratings.every(({ label, value }) => label === 'Illustrative rating' && label === ratingLabel && validRating(value)))
  assert.ok([1, 5].every(validRating))
  assert.ok([NaN, '4', 0, 5.1, Infinity].every((value) => !validRating(value)))
})

test('café and restaurant have stable sample menus and approved INR prices', () => {
  assert.equal(menuNotice, 'Sample menu and prices — for academic demonstration only.')
  const menu = (category) => facilityInformation(entries.find(({ categoryId }) => categoryId === category)).menu
  assert.deepEqual(menu('cafe').map(({ id, price }) => [id, price]), [
    ['cappuccino', 180], ['espresso', 120], ['grilled-cheese', 210], ['chocolate-muffin', 130], ['croissant', 150],
  ])
  assert.deepEqual(menu('restaurant').map(({ id, price }) => [id, price]), [
    ['paneer-butter-masala', 320], ['vegetable-biryani', 290], ['dal-tadka', 240], ['butter-naan', 90], ['gulab-jamun', 140],
  ])
  assert.deepEqual(menu('food-court').map(({ id, price }) => [id, price]), [['vegetable-rice', 290]])
  assert.deepEqual(menu('cafe').map(({ image }) => image.number), [32, 33, 34, 35, 36])
  assert.deepEqual(menu('restaurant').map(({ image }) => image.number), [37, 38, 39, 40, 41])
  assert.deepEqual(menu('food-court').map(({ image }) => image.number), [42])
  assert.equal(new Set([...menu('cafe'), ...menu('restaurant')].map(({ id }) => id)).size, 10)
  assert.equal(new Set([...menu('cafe'), ...menu('restaurant')].map(({ image }) => image.path)).size, 10)
  for (const item of [...menu('cafe'), ...menu('restaurant'), ...menu('food-court')]) {
    assert.ok(item.description && item.image.alt && item.image.path && item.image.pathData)
    if (item.id === 'espresso') assert.doesNotMatch(item.description, /chocolate/i)
  }
  assert.deepEqual(menu('bookshop'), [])
})

test('the numbered facility assignments distinguish washrooms, gate pairs, seating and lounge', () => {
  const categoryPhotos = {
    entrance: 1, exit: 2, 'check-in': 3, 'security-checkpoint': 4,
    'washroom-men': 8, 'washroom-women': 9, 'washroom-accessible': 10,
    cafe: 11, restaurant: 12, 'food-court': 13, bookshop: 14, retail: 15, 'duty-free': 16,
    charging: 17, 'drinking-water': 18, lounge: 19, 'baby-care': 22, information: 23,
    'lost-and-found': 24, 'first-aid': 25, pharmacy: 26, atm: 27, 'currency-exchange': 28,
    elevator: 29, escalator: 30, stairs: 31,
  }
  const groups = {
    'gate-a': 5, 'gate-b': 5, 'gate-c': 6, 'gate-d': 6, 'gate-e': 7, 'gate-f': 7,
    'seating-west': 20, 'seating-east': 21,
  }
  for (const entry of entries) {
    const expected = groups[entry.id.replace('bom-t2-l4-demo-facility-', '')] ?? categoryPhotos[entry.categoryId]
    assert.deepEqual(facilityInformation(entry).images.map(({ number }) => number), [expected], entry.id)
  }
  assert.equal(photoCredits['departure-lounge'].number, 20)
})
