import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { floorRouteSegments, passengerLocations } from '../src/components/map/schematic.js'
import { createMapCoordinates } from '../src/components/map/mapCoordinates.js'
import { suggestStartingNode } from '../src/services/location.js'

const dataset = JSON.parse(readFileSync(new URL('../../backend/app/data/airports/bom/dataset.json', import.meta.url)))

test('schematic maps all four corners and actual Mumbai endpoints', () => {
  const { toMapPoint } = createMapCoordinates(1000, 600)
  assert.deepEqual([
    toMapPoint({ x: 0, y: 0 }), toMapPoint({ x: 1, y: 0 }),
    toMapPoint({ x: 0, y: 1 }), toMapPoint({ x: 1, y: 1 }),
  ], [[600, 0], [600, 1000], [0, 0], [0, 1000]])
  for (const [suffix, coordinate] of [['entrance-a', [480, 55]], ['gate-a', [480, 805]]]) {
    const node = dataset.navigation_nodes.find((item) => item.id.endsWith(suffix))
    assert.deepEqual(toMapPoint(node), coordinate)
  }
})

test('location choices include public junctions and never include restricted nodes', () => {
  const nodes = [...dataset.navigation_nodes, { id: 'staff', access_zone: 'restricted' }]
  const choices = passengerLocations({ nodes, facilities: dataset.facilities })
  assert.equal(choices.filter((choice) => choice.category).length, 41)
  assert.equal(choices.length, 51)
  assert.ok(choices.some((choice) => choice.node.id.endsWith('landside-west')))
  assert.ok(!choices.some((choice) => choice.node.id === 'staff'))
})

test('segment indexes and landing ownership are preserved across floors', () => {
  const a = { id: 'a', floor_id: 'ground', x: 0, y: 1 }
  const b = { id: 'b', floor_id: 'ground', x: 0.4, y: 1 }
  const c = { id: 'c', floor_id: 'upper', x: 0.4, y: 1 }
  const walk = { from_node_id: 'a', to_node_id: 'b', kind: 'walk' }
  const elevator = { from_node_id: 'b', to_node_id: 'c', kind: 'elevator' }
  const route = { nodes: [a, b, c], edges: [walk, elevator] }
  assert.deepEqual(floorRouteSegments(route, 'ground'), [
    { edge: walk, index: 0, points: [a, b] }, { edge: elevator, index: 1, points: [b] },
  ])
  assert.deepEqual(floorRouteSegments(route, 'upper'), [{ edge: elevator, index: 1, points: [c] }])
  assert.deepEqual(floorRouteSegments(route, 'other'), [])
  assert.deepEqual(floorRouteSegments({ nodes: [a], edges: [] }, 'ground'), [])
})

test('uncalibrated Mumbai does not request GPS, including in a permission-denied browser', async () => {
  const result = await suggestStartingNode({
    calibration: dataset.floors[0].calibration_json,
    geolocation: { getCurrentPosition: () => assert.fail('GPS was requested') }, secure: true,
  })
  assert.match(result.message, /Indoor positioning is unavailable.*manually/)
  assert.equal(result.node, undefined)
})

test('future verified positioning adapter handles capability and permission failures', async () => {
  const settings = { calibration: {}, positioning: { resolvePosition: () => assert.fail('Unexpected position') } }
  assert.match((await suggestStartingNode({ ...settings, secure: false })).message, /unavailable.*manually/)
  for (const [code, expected] of [[1, /permission was denied/], [2, /position is unavailable/], [3, /timed out/]]) {
    const geolocation = { getCurrentPosition: (_, reject) => reject({ code }) }
    assert.match((await suggestStartingNode({ ...settings, secure: true, geolocation })).message, expected)
  }
})

test('future adapter returns a proposal for confirmation and rejects inaccurate or outside positions', async () => {
  const geolocation = { getCurrentPosition: (resolve) => resolve({ coords: { accuracy: 10 } }) }
  const settings = { calibration: {}, secure: true, geolocation }
  for (const [reason, expected] of [['outside', /outside/], ['poor', /accuracy is insufficient/]]) {
    const result = await suggestStartingNode({ ...settings, positioning: { resolvePosition: () => ({ reason }) } })
    assert.match(result.message, expected)
    assert.equal(result.node, undefined)
  }
  const node = { id: 'fixture' }
  const result = await suggestStartingNode({ ...settings, positioning: { resolvePosition: () => ({ node }) } })
  assert.deepEqual(result.node, node)
  assert.match(result.message, /Confirm/)
})

test('primary text, action, warning, and error pairs meet 4.5:1 contrast', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  const token = (name) => css.match(new RegExp(`--${name}: #(\\w{6})`))[1]
  const luminance = (hex) => hex.match(/../g).map((part) => Number.parseInt(part, 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
  for (const [foreground, background] of [
    ['ffffff', token('header')], ['0f172a', 'ffffff'], [token('muted'), 'ffffff'],
    [token('muted'), token('map')], ['ffffff', token('action')],
    [token('warning'), token('warning-bg')], [token('error'), 'fef2f2'], ['5025a5', 'f5f0ff'],
  ]) {
    const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
    assert.ok((lighter + 0.05) / (darker + 0.05) >= 4.5, `#${foreground} on #${background}`)
  }
})
