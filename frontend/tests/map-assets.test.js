import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { bomMapKey, graphRevision, isStaticSvg, resolveMapAsset } from '../src/components/map/mapAssets.js'
import { createMapCoordinates } from '../src/components/map/mapCoordinates.js'
import { mapManifest } from '../src/components/map/mapManifest.js'
import { facilityIcon, facilityIconIds, legendCategories } from '../src/components/map/facilityIcons.js'
import { placeMapLabels } from '../src/components/map/mapLabels.js'
import { mapRouteStyle, routeCasingWidth } from '../src/components/map/mapRouteStyle.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const source = read('../src/components/map/assets/bom-t2-l4.svg')
const dataset = JSON.parse(read('../../backend/app/data/airports/bom/dataset.json'))
const floor = dataset.floors[0]
const scope = { airportId: 'bom', terminalId: 'bom-t2', floorId: 'bom-t2-l4' }
const nodes = new Map(dataset.navigation_nodes.map((node) => [node.id, node]))
const graph = {
  nodes: [...nodes.values()],
  edges: dataset.navigation_edges.map((edge) => ({
    ...edge, from_floor_id: nodes.get(edge.from_node_id).floor_id, to_floor_id: nodes.get(edge.to_node_id).floor_id,
  })),
}
const entry = mapManifest[bomMapKey]
const asset = { url: '/local/bom.svg', format: 'svg', source }
const input = { scope, floor, graph, manifest: mapManifest, assets: { [entry.assetRef]: asset } }

test('the approved Mumbai floor resolves its original artwork without updating an empty map asset key', () => {
  assert.equal(resolveMapAsset(input).url, asset.url)
  assert.equal(resolveMapAsset(input).allowLegacyFallback, true)
  assert.equal(resolveMapAsset({ ...input, floor: { ...floor, map_asset_key: bomMapKey } }).version, entry.version)
  assert.equal(entry.verificationStatus, 'illustrative')
  assert.equal(entry.reusePermission, 'project-original')
  assert.match(entry.disclaimer, /illustrative layout, not to scale/)
})

test('map keys never resolve for other airports, terminals, floors or arbitrary paths', () => {
  for (const [field, record] of [['airportId', 'airport_id'], ['terminalId', 'terminal_id'], ['floorId', 'id']]) {
    const mismatched = { ...input, scope: { ...scope, [field]: 'other' } }
    assert.equal(resolveMapAsset(mismatched), null)
    assert.equal(resolveMapAsset({ ...mismatched, floor: { ...floor, [record]: 'other', map_asset_key: bomMapKey } }), null)
  }
  for (const map_asset_key of ['__proto__', 'constructor', '../bom.svg', 'https://example.org/map.svg', 'absent']) {
    assert.equal(resolveMapAsset({ ...input, floor: { ...floor, map_asset_key } }), null)
  }
})

test('invalid asset definitions and missing local references fail closed', () => {
  for (const change of [{ width: 0 }, { height: 600.5 }, { width: 800 }, { format: 'pdf' },
    { format: 'png' }, { assetRef: 'unknown' }]) {
    assert.equal(resolveMapAsset({ ...input, manifest: { [bomMapKey]: { ...entry, ...change } } }), null)
  }
  assert.equal(resolveMapAsset({ ...input, assets: {} }), null)
})

test('SVG allows static drawing only and disallows active, external or dimension-mismatched files', () => {
  assert.equal(isStaticSvg(source, 1000, 600), true)
  assert.equal(isStaticSvg(source, 1000, 601), false)
  for (const markup of [
    '<script>alert(1)</script>', '<g onclick="alert(1)"/>', '<foreignObject/>',
    '<image href="https://example.org/map.png"/>', '<use href="#same-document"/>', '<animate/>',
    '<g style="fill:red"/>', '<rect fill="url(//example.org/s)"/>', '<text>&x;</text>', '<g>',
  ]) {
    const modified = source.replace('</svg>', markup + '</svg>')
    assert.equal(isStaticSvg(modified, 1000, 600), false, markup)
    assert.equal(resolveMapAsset({ ...input, assets: { [entry.assetRef]: { ...asset, source: modified } } }), null)
  }
  assert.equal(isStaticSvg('<!DOCTYPE svg>' + source, 1000, 600), false)
})

test('topology revision tolerates ordering and rejects geometry, zones, edge changes and foreign records', () => {
  const reorder = { nodes: [...graph.nodes].reverse(), edges: [...graph.edges].reverse() }
  assert.equal(graphRevision(reorder), entry.graphRevision)
  assert.ok(resolveMapAsset({ ...input, graph: reorder }))
  for (const change of [
    { nodes: [{ ...graph.nodes[0], x: 0.1 }, ...graph.nodes.slice(1)] },
    { nodes: [{ ...graph.nodes[0], access_zone: 'screened' }, ...graph.nodes.slice(1)] },
    { nodes: [{ ...graph.nodes[0], airport_id: 'different' }, ...graph.nodes.slice(1)] },
    { edges: graph.edges.slice(1) },
    { edges: [{ ...graph.edges[0], airport_id: 'different' }, ...graph.edges.slice(1)] },
  ]) assert.equal(resolveMapAsset({ ...input, graph: { ...graph, ...change } }), null)
})

test('wide and portrait floors share the same corner, interior and aspect-ratio transforms', () => {
  for (const [width, height] of [[1000, 600], [1600, 750], [750, 1250]]) {
    const { bounds, panBounds, toMapPoint, toSvgPoint } = createMapCoordinates(width, height)
    assert.deepEqual(bounds, [[0, 0], [height, width]])
    assert.deepEqual(panBounds, [[-height * 0.4, -width * 0.4], [height * 1.4, width * 1.4]])
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.25, 0.375]]) {
      assert.deepEqual(toSvgPoint({ x, y }), [x * width, y * height])
      assert.deepEqual(toMapPoint({ x, y }), [(1 - y) * height, x * width])
    }
  }
})

function rectangles(groupId) {
  const group = source.split('id="' + groupId + '"')[1].split('</g>')[0]
  const elements = [...group.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/g)]
  assert.equal(elements.length, (group.match(/<\w+/g) ?? []).length, 'group holds only explicit rectangles')
  return elements.map((entry) => entry.slice(1).map(Number))
}

// Clip the exact segment AB against a rectangle. The result is its covered interval on [0, 1].
function interval([ax, ay], [bx, by], [x, y, w, h], margin = 0) {
  let enter = 0
  let exit = 1
  for (const [start, end, min, max] of [[ax, bx, x - margin, x + w + margin], [ay, by, y - margin, y + h + margin]]) {
    const delta = end - start
    if (delta === 0) {
      if (start < min || start > max) return null
      continue
    }
    const first = (min - start) / delta
    const last = (max - start) / delta
    enter = Math.max(enter, Math.min(first, last))
    exit = Math.min(exit, Math.max(first, last))
    if (enter > exit) return null
  }
  return [enter, exit]
}

test('all 99 directed Mumbai edges and 41 facility anchors fit the authored walkable areas', () => {
  const { toSvgPoint } = createMapCoordinates(entry.width, entry.height)
  const walkable = rectangles('walkable-areas')
  const obstacles = rectangles('solid-obstacles')
  assert.equal(graph.edges.length, 99)
  assert.equal(dataset.facilities.length, 41)
  assert.equal(walkable.length, 3)
  assert.ok(obstacles.length >= 25)
  for (const node of nodes.values()) {
    const point = toSvgPoint(node)
    assert.ok(walkable.some((area) => interval(point, point, area)), node.id)
    assert.ok(obstacles.every((area) => !interval(point, point, area, 3)), node.id)
  }
  for (const edge of graph.edges) {
    const start = nodes.get(edge.from_node_id)
    const end = nodes.get(edge.to_node_id)
    const a = toSvgPoint(start)
    const b = toSvgPoint(end)
    const coverage = walkable.map((area) => interval(a, b, area)).filter(Boolean).sort((l, r) => l[0] - r[0])
    let covered = 0
    for (const [enter, exit] of coverage) {
      assert.ok(enter <= covered + 1e-9, edge.id + ' leaves the walkable area')
      covered = Math.max(covered, exit)
    }
    assert.equal(covered, 1, edge.id)
    assert.ok(obstacles.every((area) => !interval(a, b, area, 3)), edge.id + ' crosses a wall or fixture')
    assert.ok(obstacles.every((area) => !interval(a, b, area, routeCasingWidth / 2 + 2)),
      edge.id + ' leaves insufficient room for the route casing and architectural stroke')
    assert.equal(Boolean(interval(a, b, [494, 192, 0, 67])), edge.kind === 'checkpoint', edge.id)
  }
})

test('all 28 actual categories have distinct static local pictograms and unknown categories fall back safely', () => {
  assert.equal(facilityIconIds.length, 28)
  assert.deepEqual([...facilityIconIds].sort(), dataset.facility_categories.map(({ id }) => id).sort())
  const paths = new Set()
  for (const id of [...facilityIconIds, 'unknown']) {
    const { path, tone } = facilityIcon(id)
    const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="${path}"/></svg>`
    assert.ok(isStaticSvg(icon, 24, 24), id)
    assert.match(path, /^[Mm][MmLlHhVvCcQqAaZz0-9 .-]+$/)
    assert.match(tone, /^[a-z]+$/)
    paths.add(path)
  }
  assert.equal(paths.size, 29)
  assert.equal(facilityIcon('__proto__').tone, 'neutral')
  assert.equal(facilityIcon('unknown').group, 'Other facilities')
  assert.equal(new Set(legendCategories.map(([id]) => facilityIcon(id).tone)).size, 10)
})

test('map label placement favors endpoints, stays clear of controls and hides lower-priority collisions', () => {
  const items = [
    { key: 'facility', x: 52, y: 96, width: 75, priority: 2 },
    { key: 'endpoint', x: 50, y: 65, width: 75, priority: 5 },
    { key: 'hidden', x: 43, y: 72, width: 75, priority: 0 },
    { key: 'outside', x: -150, y: 90, width: 50, priority: 3 },
  ]
  const layout = placeMapLabels(items, { x: 156, y: 110 }, { left: 0, top: 0, right: 156, bottom: 40 })
  assert.equal(layout.get('endpoint'), 'right')
  assert.equal(layout.has('hidden'), false)
  assert.equal(layout.has('outside'), false)
  const overlap = placeMapLabels([
    { key: 'endpoint', x: 15, y: 30, width: 52, priority: 5 },
    { key: 'facility', x: 15, y: 30, width: 52, priority: 1 },
  ], { x: 92, y: 60 })
  assert.deepEqual([...overlap.keys()], ['endpoint'])
})

test('blue route and selected step use distinct styles within the authored casing width at any zoom', () => {
  assert.equal(mapManifest[bomMapKey].version, '1.1.0')
  for (const zoom of [-4, -1.25, 0, 2]) {
    const route = mapRouteStyle(zoom, false)
    const step = mapRouteStyle(zoom, true)
    assert.notEqual(route.color, step.color)
    for (const style of [route, step]) {
      assert.ok(style.weight < style.casing)
      assert.ok(style.casing / 2 ** zoom <= routeCasingWidth)
    }
  }
})
