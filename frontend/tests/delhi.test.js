import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { facilityInformation, menuNotice } from '../src/data/facilities/catalogue.js'
import { photoCredits } from '../src/data/facilities/photoCredits.js'
import { resolveMapAsset } from '../src/components/map/mapAssets.js'
import { mapManifest } from '../src/components/map/mapManifest.js'
import { routeCasingWidth } from '../src/components/map/mapRouteStyle.js'
import { floorLabel } from '../src/services/floorLabel.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const data = JSON.parse(read('../../backend/app/data/airports/del/dataset.json'))
const bom = JSON.parse(read('../../backend/app/data/airports/bom/dataset.json'))
const svg = read('../src/components/map/assets/del-t3-departures.svg')
const [floor] = data.floors
const asset = mapManifest[floor.map_asset_key]
const { width, height } = asset
const scope = { airportId: 'del', terminalId: 'del-t3', floorId: floor.id }
const nodes = new Map(data.navigation_nodes.map((node) => [node.id, node]))
const point = (id) => [nodes.get(id).x * width, nodes.get(id).y * height]

function rectangles(group) {
  const contents = svg.split(`id="${group}"`)[1].split('</g>')[0]
  return [...contents.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/g)]
    .map(([, x, y, w, h]) => [+x, +y, +x + +w, +y + +h])
}

// Clip a segment to a rectangle to get the interval of the edge inside it.
function intersection(start, end, box, inset = 0) {
  let lo = 0
  let hi = 1
  for (let axis = 0; axis < 2; axis += 1) {
    const delta = end[axis] - start[axis]
    const low = box[axis] + inset - start[axis]
    const high = box[axis + 2] - inset - start[axis]
    if (delta === 0) {
      if (low > 0 || high < 0) return null
      continue
    }
    lo = Math.max(lo, Math.min(low / delta, high / delta))
    hi = Math.min(hi, Math.max(low / delta, high / delta))
  }
  return lo <= hi ? [lo, hi] : null
}

test('Delhi map matches only its own graph, floor and independent dimensions', () => {
  const graph = { nodes: data.navigation_nodes, edges: data.navigation_edges.map((edge) => ({
    ...edge, from_floor_id: floor.id, to_floor_id: floor.id,
  })) }
  const args = { scope, floor, graph, manifest: mapManifest, assets: {
    [asset.assetRef]: { url: '/del.svg', source: svg, format: 'svg' },
  } }
  const resolved = resolveMapAsset(args)
  assert.deepEqual([resolved.width, resolved.height, resolved.allowLegacyFallback], [1600, 1000, false])
  assert.deepEqual(point('del-t3-departures-entrance-west'), [225, 890])
  assert.equal(resolveMapAsset({ ...args, floor: { ...floor, map_asset_key: '' } }), null)
  assert.equal(resolveMapAsset({ ...args, graph: { ...graph, edges: graph.edges.slice(1) } }), null)
  assert.equal(resolveMapAsset({ ...args, scope: { ...scope, airportId: 'bom' } }), null)
  assert.equal(floorLabel(floor.level, floor.label), 'Departures demonstration area')
  assert.equal(floorLabel(bom.floors[0].level, bom.floors[0].label), 'Level 4')
})

test('every Delhi node, facility and route overlay clears the authored corridors and obstacles', () => {
  const walkable = rectangles('walkable')
  const obstacles = rectangles('solid-obstacles')
  const clearance = routeCasingWidth / 2
  const openGap = [495, 96, 1080, 452]
  assert.equal(walkable.length, 6)
  assert.equal(obstacles.length, 12)
  const safeEdge = (a, b, label) => {
    const intervals = walkable.map((box) => intersection(a, b, box, clearance)).filter(Boolean)
      .sort(([x], [y]) => x - y)
    let covered = 0
    for (const [lo, hi] of intervals) {
      assert.ok(lo <= covered + 1e-8, label)
      covered = Math.max(covered, hi)
    }
    assert.ok(covered >= 1 - 1e-8, label)
    for (const box of [...obstacles, openGap]) assert.equal(intersection(a, b, box, -clearance), null, label)
  }
  for (const node of nodes.values()) safeEdge(point(node.id), point(node.id), node.id)
  for (const facility of data.facilities) assert.ok(nodes.has(facility.node_id), facility.id)
  for (const edge of data.navigation_edges) {
    safeEdge(point(edge.from_node_id), point(edge.to_node_id), edge.id)
    const origin = nodes.get(edge.from_node_id).access_zone
    const destination = nodes.get(edge.to_node_id).access_zone
    if (edge.kind === 'checkpoint') assert.deepEqual([origin, destination], ['landside', 'screened'])
    else assert.equal(origin, destination)
  }
  assert.equal(data.navigation_edges.filter(({ kind }) => kind === 'checkpoint').length, 2)
})

test('Delhi uses scoped commercial samples and existing credited photography across its facilities', () => {
  const details = new Map()
  const categories = new Set(bom.facility_categories.map(({ id }) => id))
  for (const facility of data.facilities) {
    assert.ok(categories.has(facility.category_id), facility.id)
    const info = facilityInformation({ airportId: 'del', id: facility.id, categoryId: facility.category_id })
    assert.ok(info.description.trim() && info.images[0].alt.trim(), facility.id)
    const { id, path, sourceUrl, licenseUrl, status } = info.images[0]
    assert.deepEqual({ path, sourceUrl, licenseUrl, status }, ((credit) => ({
      path: credit.path, sourceUrl: credit.sourceUrl, licenseUrl: credit.licenseUrl, status: 'representative',
    }))(photoCredits[id]))
    if (info.rating) details.set(facility.category_id, info)
    else assert.equal(info.menu.length, 0)
  }
  assert.deepEqual([...details.keys()].sort(), ['bookshop', 'cafe', 'duty-free', 'food-court', 'lounge', 'restaurant', 'retail'])
  assert.ok([...details.values()].every(({ rating }) => rating.label === 'Illustrative rating'))
  const menu = (id) => details.get(id).menu.map(({ image, ...item }) => [item.id, item.price, image.id, item.description])
  for (const [category, id] of [['cafe', 'cafe-west'], ['restaurant', 'restaurant-a'], ['food-court', 'food-court-a']]) {
    const approved = facilityInformation({ airportId: 'bom', id: 'bom-t2-l4-demo-facility-' + id, categoryId: category })
    assert.deepEqual(menu(category), approved.menu.map(({ image, ...item }) => [item.id, item.price, image.id, item.description]))
  }
  assert.equal(new Set(['cafe', 'restaurant', 'food-court'].flatMap((id) => menu(id).map((item) => item[2]))).size, 11)
  assert.equal(menuNotice, 'Sample menu and prices — for academic demonstration only.')
  assert.equal(details.get('retail').images[0].id, 'retail-shop')
})

test('Delhi keeps separate landside and screened charging anchors with the same credited photograph', () => {
  const charging = data.facilities.filter(({ category_id }) => category_id === 'charging')
  assert.deepEqual(charging.map(({ name, node_id }) => [name, nodes.get(node_id).access_zone]), [
    ['West Pier Charging Station', 'screened'], ['Landside Charging Station', 'landside'],
  ])
  for (const { id } of charging) {
    const info = facilityInformation({ airportId: 'del', id, categoryId: 'charging' })
    assert.equal(info.images[0].id, 'charging-station')
    assert.equal(info.images[0].status, 'representative')
    assert.match(info.description, /charging point in the demonstration/)
  }
})
