import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { facilityInformation } from '../src/data/facilities/catalogue.js'
import { photoCredits } from '../src/data/facilities/photoCredits.js'

// Connect to a disposable Chrome profile started by the local verification harness.
const debugging = process.argv[2]
const focusedPhotos = process.argv.includes('--facility-photos-only')
const delhiOnly = process.argv.includes('--delhi')
const delhiChargingOnly = process.argv.includes('--delhi-charging')
const screenshots = process.env.AEROGUIDE_SMOKE_SCREENSHOTS
const origin = process.env.AEROGUIDE_SMOKE_FRONTEND ?? 'http://127.0.0.1:5173'
const api = process.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000'
const prefix = 'bom-t2-l4-demo-'
const [tab] = (await (await fetch(`${debugging}/json/list`)).json()).filter((entry) => entry.type === 'page')
const socket = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true })
  socket.addEventListener('error', reject, { once: true })
})

let serial = 0
const responses = new Map()
const external = []
const browserErrors = []
let holdPattern = null
let held = null
let failRoute = false
let soloAirportResponse = null
let overrideFloor = null
let failArtwork = false
let failPhotos = false
const finderRequests = []
let routeRequests = 0

function send(method, params = {}) {
  const id = ++serial
  return new Promise((resolve, reject) => {
    responses.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
}

function resolveInterception(method, params) {
  // Chrome can cancel a paused request before it receives the continuation.
  send(method, params).catch((error) => {
    if (!/Invalid (InterceptionId|requestId)|not found/i.test(error.message)) browserErrors.push(error.message)
  })
}

socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data)
  if (message.id) {
    const pending = responses.get(message.id)
    responses.delete(message.id)
    if (message.error) pending.reject(new Error(message.error.message))
    else pending.resolve(message.result)
    return
  }
  if (message.method === 'Runtime.exceptionThrown') {
    browserErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text)
  }
  if (message.method !== 'Fetch.requestPaused') return
  const { requestId, request, resourceType } = message.params
  const url = new URL(request.url)
  if (request.method === 'POST' && url.origin === api) {
    if (url.pathname.endsWith('/facilities/nearest') && request.postData) finderRequests.push(JSON.parse(request.postData))
    if (url.pathname.endsWith('/routes/calculate')) routeRequests++
  }
  const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (!isLoopback && ['http:', 'https:'].includes(url.protocol)) {
    external.push(request.url)
    resolveInterception('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
  } else if (resourceType === 'Image' && url.origin === origin &&
    ((failArtwork && /\/bom-t2-l4\.svg$/.test(url.pathname)) ||
      (failPhotos && /\/(washroom|espresso|cappuccino)\.webp$/.test(url.pathname)))) {
    resolveInterception('Fetch.failRequest', { requestId, errorReason: 'Failed' })
  } else if (overrideFloor && url.origin === api && url.pathname === '/api/airports/bom/terminals/bom-t2/floors') {
    resolveInterception('Fetch.fulfillRequest', {
      requestId, responseCode: 200, body: Buffer.from(JSON.stringify(overrideFloor)).toString('base64'),
      responseHeaders: [
        { name: 'Content-Type', value: 'application/json' },
        { name: 'Access-Control-Allow-Origin', value: origin },
      ],
    })
  } else if (soloAirportResponse && url.origin === api && url.pathname === '/api/airports' && request.method === 'GET') {
    resolveInterception('Fetch.fulfillRequest', {
      requestId, responseCode: 200, body: Buffer.from(JSON.stringify(soloAirportResponse)).toString('base64'),
      responseHeaders: [
        { name: 'Content-Type', value: 'application/json' },
        { name: 'Access-Control-Allow-Origin', value: origin },
      ],
    })
  } else if (holdPattern && holdPattern.test(url.pathname) && request.method !== 'OPTIONS') {
    held = { requestId, request }
    holdPattern = null
  } else if (failRoute && request.method === 'POST') {
    failRoute = false
    resolveInterception('Fetch.failRequest', { requestId, errorReason: 'ConnectionReset' })
  } else {
    resolveInterception('Fetch.continueRequest', { requestId })
  }
})

async function evaluate(fn, ...args) {
  const expression = `(${fn})(...JSON.parse(${JSON.stringify(JSON.stringify(args))}))`
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
  return result.result.value
}

async function eventually(predicate, label) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = await predicate()
    if (value) return value
    await delay(80)
  }
  throw new Error(`Timed out: ${label}`)
}

const exists = (selector) => evaluate((s) => Boolean(document.querySelector(s)), selector)
const bodyIncludes = (text) => evaluate((value) => document.body.innerText.includes(value), text)
const textOf = (selector) => evaluate((s) => document.querySelector(s)?.textContent ?? '', selector)
const find = () => click('button.primary')
const clear = () => byText('Clear route')
const detailsPanel = '.facility-details-panel'
const detailsClose = '[aria-label="Close location details"]'

const facilityMarker = (suffix) => `[data-map-facility="${prefix}facility-${suffix}"]`

async function click(selector) {
  assert.ok(await evaluate((s) => {
    const element = document.querySelector(s)
    if (!element || element.disabled) return false
    element.click()
    return true
  }, selector), selector)
}

async function byText(label) {
  await eventually(() => evaluate((wanted) => {
    const element = [...document.querySelectorAll('button')].find((item) => item.textContent.trim() === wanted)
    if (!element || element.disabled) return false
    element.click()
    return true
  }, label), `button ${label}`)
}

async function choose(selector, value) {
  await eventually(() => evaluate((s, v) => {
    const element = document.querySelector(s)
    if (!element || ![...element.options].some((item) => item.value === v)) return false
    element.value = v
    element.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }, selector, value), `${selector} offers ${value}`)
}

async function search(selector, value) {
  await evaluate((s, text) => {
    const element = document.querySelector(s)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, text)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }, selector, value)
}

async function key(name, code) {
  for (const type of ['keyDown', 'keyUp']) {
    const text = name === 'Enter' && type === 'keyDown' ? '\r' : undefined
    await send('Input.dispatchKeyEvent', { type, key: name, code: name, text, windowsVirtualKeyCode: code })
  }
}

async function touch(selector) {
  const point = await evaluate((selector) => {
    const element = document.querySelector(selector)
    element.scrollIntoView({ block: 'center' })
    const rect = element.getBoundingClientRect()
    return { x: rect.left + rect.width / 2 - visualViewport.offsetLeft,
      y: rect.top + rect.height / 2 - visualViewport.offsetTop }
  }, selector)
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

async function markerBox(scroll = true) {
  if (scroll) {
    await evaluate(() => document.querySelector('.map-canvas').scrollIntoView({ block: 'center', behavior: 'instant' }))
    await delay(140)
  }
  return evaluate(() => {
    const rect = document.querySelector('.map-canvas').getBoundingClientRect()
    return {
      x: rect.x + rect.width / 2 - visualViewport.offsetLeft,
      y: rect.y + rect.height / 2 - visualViewport.offsetTop,
    }
  })
}

async function pan(mouse) {
  const { x, y } = await markerBox(mouse)
  const transform = () => evaluate(() => document.querySelector('.leaflet-map-pane').style.transform)
  const before = await transform()
  if (mouse) {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
    for (const offset of [10, 35, 65]) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + offset, y, button: 'left', buttons: 1 })
      await delay(25)
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + 65, y, button: 'left', clickCount: 1 })
  } else {
    await eventually(() => exists('.map-canvas.leaflet-touch-drag.leaflet-touch-zoom'), 'touch handlers enabled')
    const hit = await evaluate((x, y) => ({
      target: document.elementFromPoint(x, y)?.closest('.map-canvas')?.className,
      stack: document.elementsFromPoint(x, y).map((element) => `${element.tagName}.${element.className}`),
      visual: { height: visualViewport.height, offsetTop: visualViewport.offsetTop },
    }), x, y)
    assert.ok(hit.target, `Touch begins inside the map at ${x}, ${y}: ${JSON.stringify(hit)}`)
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
    for (const offset of [20, 45, 65]) {
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + offset, y, id: 1 }] })
      await delay(25)
    }
    const moved = await transform()
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    if (moved !== before) return
  }
  await eventually(async () => await transform() !== before, 'pointer pans the map')
}

async function pinch(start = '[title="Passenger Entrance A"]', finish = '[title="Demo Boarding Gate A"]') {
  const { x, y } = await markerBox(false)
  const distance = () => evaluate((start, finish) => Math.abs(
    document.querySelector(start).getBoundingClientRect().x -
    document.querySelector(finish).getBoundingClientRect().x,
  ), start, finish)
  const before = await distance()
  const touchPoints = (offset) => [{ x: x - offset, y, id: 1 }, { x: x + offset, y, id: 2 }]
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoints(24) })
  for (const offset of [36, 48]) {
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPoints(offset) })
    await delay(40)
  }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await eventually(async () => await distance() > before * 1.15, 'pinch increases the map scale')
}

async function checkLayout(width, mobile) {
  const result = await evaluate(() => {
    const box = (selector) => {
      const { left, right, top, bottom, width, height } = document.querySelector(selector).getBoundingClientRect()
      return { left, right, top, bottom, width, height }
    }
    return {
      viewport: innerWidth, content: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
      planner: box('.planner'), map: box('.indoor-map'), canvas: box('.map-canvas'), directions: box('.directions'),
      controlHeight: box('.map-controls button').height,
      panes: document.querySelectorAll('.leaflet-map-pane').length,
    }
  })
  assert.equal(result.viewport, width)
  assert.equal(result.scroll, result.content, 'horizontal page overflow')
  assert.equal(result.panes, 1)
  if (mobile) {
    assert.ok(result.planner.bottom <= result.map.top && result.map.bottom <= result.directions.top)
    assert.ok(result.canvas.width >= 320 && result.canvas.height >= 275 && result.controlHeight >= 44,
      JSON.stringify(result.canvas))
  } else {
    assert.ok(result.planner.right <= result.map.left && result.map.right <= result.directions.left)
    assert.ok(result.canvas.width >= 560 && result.canvas.height >= 350)
  }
}

async function chooseBom() {
  await choose('#Airport', 'bom')
  await choose('#Terminal', 'bom-t2')
  await choose('#Floor', 'bom-t2-l4')
  await eventually(() => exists('.map-canvas[data-map-ready="true"] .leaflet-artwork-pane img'), 'BOM local SVG artwork')
  assert.ok(!await exists('.leaflet-graph-pane svg path'), 'passenger map hides graph edges and junctions')
  assert.ok(await bodyIncludes('Academic demonstration map — illustrative layout, not to scale. Not intended for real-world airport navigation.'))
}

async function checkArtworkAnchors() {
  const offsets = await evaluate(() => {
    const image = document.querySelector('.leaflet-artwork-pane img')
    const art = image.getBoundingClientRect()
    const offset = (name, x, y) => {
      const marker = document.querySelector(`[title="${name}"]`).getBoundingClientRect()
      return Math.hypot(marker.x + marker.width / 2 - art.x - art.width * x,
        marker.y + marker.height / 2 - art.y - art.height * y)
    }
    const label = document.querySelector('.leaflet-tooltip.facility-label')
    return [image.naturalWidth, image.naturalHeight, art.width / art.height, Boolean(label?.innerText.trim()),
      offset('Passenger Entrance A', 0.055, 0.2), offset('Demo Boarding Gate A', 0.805, 0.2)]
  })
  assert.deepEqual(offsets.slice(0, 2), [1000, 600])
  assert.ok(Math.abs(offsets[2] - 1000 / 600) < 0.02)
  assert.equal(offsets[3], true, 'has readable facility labels on the artwork')
  assert.ok(offsets.slice(4).every((value) => value < 4), JSON.stringify(offsets))
}

async function checkWayfindingLegendAndIcons(mobile) {
  const result = await evaluate(() => {
    const markers = [...document.querySelectorAll('[data-map-facility]')]
    const entrance = document.querySelector('[title="Passenger Entrance A"]')
    const gate = document.querySelector('[title="Demo Boarding Gate A"]')
    const badge = (marker) => marker.querySelector('.marker-badge')
    return {
      count: markers.length,
      named: markers.every((marker) => marker.getAttribute('aria-label')?.includes(marker.title) &&
        marker.tabIndex === 0 && !!marker.querySelector('svg path')),
      colors: [entrance, gate].map((marker) => getComputedStyle(badge(marker)).backgroundColor),
      iconWidth: badge(entrance).querySelector('svg').getBoundingClientRect().width,
      labelCount: document.querySelectorAll('.facility-label').length,
    }
  })
  assert.equal(result.count, 41)
  assert.equal(result.named, true)
  assert.deepEqual(result.colors, ['rgb(36, 87, 131)', 'rgb(137, 86, 5)'])
  assert.ok(result.iconWidth >= 17)
  assert.ok(result.labelCount > 0 && result.labelCount < result.count)
  if (mobile) await touch('.map-legend summary')
  else {
    assert.ok(await evaluate(() => {
      const summary = document.querySelector('.map-legend summary')
      summary.focus()
      return summary === document.activeElement
    }))
    await key('Enter', 13)
  }
  await eventually(() => exists('.map-legend[open]'), 'legend opens')
  assert.equal(await evaluate(() => document.querySelectorAll('.map-legend svg path').length), 10)
  assert.match(await textOf('.map-legend'), /Current direction step.*Simulated screening/s)
  await click('.map-legend summary')
}

async function startAtViewport(width, height, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile })
  await send('Page.navigate', { url: `${origin}/navigation` })
  await eventually(async () => await bodyIncludes('AeroGuide') && await bodyIncludes('API connected'), 'guest workspace ready')
  await eventually(() => exists('#Airport option[value="bom"]'), 'airport data ready')
  await chooseBom()
  assert.ok(await bodyIncludes('Guest'))
  assert.ok(await bodyIncludes('BOM Terminal 2 — academic demonstration, illustrative and not to scale.'))
  await checkLayout(width, mobile)
  await checkArtworkAnchors()
  await checkWayfindingLegendAndIcons(mobile)
}

async function checkScreen(path, heading) {
  await eventually(() => evaluate((path, heading) => location.pathname === path &&
    document.querySelector('main h1')?.textContent === heading, path, heading), `${path} · ${heading}`)
  assert.ok(await evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth))
}

async function reloadAccountPage(path, heading) {
  const previousDocument = await evaluate(() => performance.timeOrigin)
  await send('Page.reload')
  await eventually(() => evaluate((previous) => performance.timeOrigin !== previous, previousDocument),
    'fresh document after reload')
  await checkScreen(path, heading)
}

async function fillAccount(email, password, name) {
  await search('#email', email)
  await search('#password', password)
  if (name) {
    await search('#full_name', name)
    await search('#confirm', password)
  }
}

const simulationStatus = () => textOf('.facility-search-action strong')
const resultNames = () => evaluate(() => [...document.querySelectorAll('.facility-card h3')].map((node) => node.textContent))

async function chooseFinderLocation(id, label = '', method = 'pointer') {
  const input = '#facility-start-search'
  await eventually(() => evaluate((selector) => {
    const field = document.querySelector(selector)
    if (!field || field.disabled) return false
    field.focus()
    field.click()
    return true
  }, input), 'open starting-location picker')
  await search(input, label)
  const option = `[role="option"][data-location-key="${id}"]`
  await eventually(() => exists(option), 'matching starting-location option')
  if (method === 'touch') await touch(option)
  else await click(option)
  await eventually(() => evaluate((selector) => {
    const field = document.querySelector(selector)
    return field.value && field.getAttribute('aria-expanded') === 'false'
  }, input), 'selected starting location')
}

async function chooseFinderOrigin(name = 'entrance-a', method) {
  await choose('#Airport', 'bom')
  await choose('#Terminal', 'bom-t2')
  await choose('#Floor', 'bom-t2-l4')
  await chooseFinderLocation(prefix + 'facility-' + name,
    name === 'gate-a' ? 'Demo Boarding Gate A' : 'Passenger Entrance A', method)
}

async function chooseFinderCategory(name) {
  if (!await exists('.facility-category-list[open]')) await click('.facility-category-list summary')
  await search('#facility-category-search', name)
  await byText(name)
}

async function checkFinderStatusLayout(mobile) {
  const layout = await evaluate(() => {
    const button = document.querySelector('.facility-search-action button').getBoundingClientRect()
    const status = document.querySelector('.facility-search-action p').getBoundingClientRect()
    const width = document.documentElement.clientWidth
    return { width, scrollWidth: document.documentElement.scrollWidth,
      overflow: [...document.querySelectorAll('body *')].map((node) => ({
        name: node.id || node.getAttribute('class') || node.localName, right: node.getBoundingClientRect().right,
      })).filter(({ right }) => right > width + 1).slice(0, 10),
      beside: status.left >= button.right && status.top < button.bottom,
      below: status.top >= button.bottom && status.top - button.bottom <= 16, touch: button.height }
  })
  assert.equal(layout.scrollWidth, layout.width, JSON.stringify(layout))
  assert.ok(mobile ? layout.below && layout.touch >= 44 : layout.beside, JSON.stringify(layout))
}

async function chromeFacilityFlow() {
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `${origin}/home` })
  await checkScreen('/home', 'Welcome to AeroGuide, guest')
  await click('main a[href="/facilities"]')
  await checkScreen('/facilities', 'Find Facilities')
  await checkFinderStatusLayout(false)
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.finder-form h2')].map((item) => item.textContent)),
    ['1. Where are you?', '2. What are you looking for?', '3. Passenger status'])
  assert.ok(!await exists('.finder-advanced[open]'))
  assert.ok((await textOf('.finder-advanced summary')).includes('All terminals · Fastest'))
  await chooseFinderOrigin()
  await click('.finder-location-control button:first-of-type')
  assert.equal(await evaluate(() => document.querySelector('#facility-start-search').value), '')
  await click('#facility-start-search')
  await search('#facility-start-search', 'No such location')
  await eventually(() => bodyIncludes('No matching locations'), 'no location matches')
  await search('#facility-start-search', 'Passenger Entrance A')
  await eventually(() => exists('[data-location-key="bom-t2-l4-demo-facility-entrance-a"]'), 'filtered location')
  await key('ArrowDown', 40)
  assert.ok(await evaluate(() => !!document.querySelector('#facility-start-search').getAttribute('aria-activedescendant')))
  await key('Enter', 13)
  await eventually(() => evaluate(() => document.querySelector('#facility-start-search').value === 'Passenger Entrance A' &&
    document.querySelector('#facility-start-search').getAttribute('aria-expanded') === 'false'), 'keyboard commits location')
  await byText('Use current location')
  await eventually(() => bodyIncludes('Indoor positioning is unavailable'), 'manual fallback')
  assert.equal(await evaluate(() => window.__gpsCalls), 0)
  await byText('Choose manually')
  assert.equal(await evaluate(() => document.activeElement.id), 'facility-start-search')

  await byText('Washrooms')
  assert.ok(await evaluate(() => [...document.querySelectorAll('.finder-category-card')]
    .some((item) => item.textContent.trim() === 'Washrooms' && item.getAttribute('aria-pressed') === 'true')))
  await click('.facility-category-list summary')
  assert.equal(await evaluate(() => document.querySelectorAll('.facility-group-buttons button').length), 28)
  const attemptsBeforeKeyboard = finderRequests.length
  assert.ok(await evaluate(() => {
    const button = document.querySelector('.facility-search-action button')
    button.focus()
    return document.activeElement === button && !button.disabled
  }), 'Search is enabled and keyboard focused')
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown', code: 'Enter', key: 'Enter', text: '\r', windowsVirtualKeyCode: 13,
  })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 })
  await eventually(() => finderRequests.length > attemptsBeforeKeyboard, 'keyboard submits finder search')
  await eventually(async () => (await resultNames()).length === 3, 'grouped washroom results')
  assert.equal(finderRequests.at(-1).category_ids.length, 3)
  await chooseFinderCategory('Charging station')
  await byText('Search')
  await eventually(async () => (await resultNames()).includes('Charging Station A'), 'landside charging result')
  assert.deepEqual(await resultNames(), ['Charging Station A'])

  await chooseFinderCategory('Boarding gate')
  await byText('Search')
  await eventually(() => bodyIncludes('No reachable facilities found'), 'landside-only gate outcome')
  assert.ok(await bodyIncludes('Some airport facilities may be beyond security'))
  assert.ok(await bodyIncludes('Your settings are unchanged'))
  assert.ok(!(await textOf('.facility-panel[aria-labelledby]')).includes('Demo Boarding Gate A'))
  assert.deepEqual(await resultNames(), [])
  assert.equal(await simulationStatus(), 'Landside only · Unscreened')
  assert.deepEqual(finderRequests.at(-1).simulation, { eligibility: 'landside_only', initial_screening_state: 'unscreened' })
  const attempts = finderRequests.length
  await delay(180)
  assert.equal(finderRequests.length, attempts)
  assert.ok(await evaluate(() => document.querySelector('input[value="landside_only"]').checked))
  await click('.finder-passenger-card:has([value="eligible_departure"])')
  assert.equal(await simulationStatus(), 'Eligible departure · Unscreened')
  assert.ok(await bodyIncludes('Not yet screened'))
  assert.ok(!await bodyIncludes('Some airport facilities may be beyond security'))
  assert.equal(finderRequests.length, attempts)
  await byText('Search')
  await eventually(async () => (await resultNames()).length === 5, 'first page of eligible gates')
  assert.deepEqual(finderRequests.at(-1).simulation, { eligibility: 'eligible_departure', initial_screening_state: 'unscreened' })
  assert.ok(await bodyIncludes('Simulated checkpoint required'))
  holdPattern = /\/facilities\/nearest$/
  await byText('Show more')
  await eventually(() => held, 'stale pagination request')
  await chooseFinderCategory('Charging station')
  await releaseHeld()
  assert.deepEqual(await resultNames(), [])
  assert.ok(!await bodyIncludes('Some airport facilities may be beyond security'))
  await chooseFinderCategory('Boarding gate')
  await byText('Search')
  await eventually(async () => (await resultNames()).length === 5, 'reset pagination')
  await byText('Show more')
  await eventually(async () => (await resultNames()).length === 6, 'all six eligible gates')
  assert.equal(new Set(await resultNames()).size, 6)
  assert.equal(finderRequests.at(-1).offset, 5)

  await chooseFinderCategory('Charging station')
  await click('.finder-advanced summary')
  assert.ok(await exists('.finder-advanced[open]'))
  await choose('#facility-preference', 'step_free')
  await click('.finder-advanced summary')
  assert.ok(!await exists('.finder-advanced[open]'))
  assert.ok((await textOf('.finder-advanced summary')).includes('All terminals · Step-free'))
  await byText('Search')
  await eventually(() => bodyIncludes('No permitted step-free route'), 'step-free unavailable')
  assert.ok(!await bodyIncludes('Some airport facilities may be beyond security'))
  await click('.finder-advanced summary')
  await choose('#facility-preference', 'fastest')
  await click('.finder-advanced summary')
  failRoute = true
  await byText('Search')
  await eventually(() => bodyIncludes('Cannot reach the local AeroGuide API'), 'finder network error')
  assert.ok(!await bodyIncludes('Some airport facilities may be beyond security'))
  await byText('Retry search')
  await eventually(async () => (await resultNames()).length === 2, 'eligible charging after retry')
  assert.deepEqual(await resultNames(), ['Charging Station A', 'Charging Station B'])
  assert.ok(await bodyIncludes('55 sec estimated'))
  assert.ok(await bodyIncludes('5 min 40 sec estimated'))

  const routesBefore = routeRequests
  assert.ok(await exists('[aria-label="Navigate to Charging Station B"]'))
  const resultsBeforeDetails = await resultNames()
  await click('[aria-label="View details for Charging Station B"]')
  await eventually(() => exists(detailsPanel), 'Finder detail opens')
  assert.equal(await textOf(`${detailsPanel} header h3`), 'Charging Station B')
  assert.ok((await textOf(detailsPanel)).includes('requires a simulated checkpoint'))
  await key('Escape', 27)
  await eventually(async () => !await exists(detailsPanel), 'Finder escape closes details')
  await eventually(() => evaluate(() => document.activeElement.getAttribute('aria-label') === 'View details for Charging Station B'),
    'Finder restores focus to the details opener')
  assert.deepEqual(await resultNames(), resultsBeforeDetails)
  assert.equal(await simulationStatus(), 'Eligible departure · Unscreened')
  await click('[aria-label="View details for Charging Station B"]')
  await click('.facility-details-actions .primary')
  await eventually(() => evaluate((prefix) => location.pathname === '/navigation' &&
    document.querySelector('#start-node')?.value === prefix + 'facility-entrance-a' &&
    document.querySelector('#destination-node')?.value === prefix + 'facility-charging-east', prefix), 'prefilled navigator')
  assert.equal(routeRequests, routesBefore, 'handoff must not calculate automatically')
  assert.ok(!await exists(detailsPanel))
  await find()
  await eventually(() => bodyIncludes('5 min 40 sec'), 'confirmed charging route')
  assert.ok(await exists('[data-route-edge]'))
  await byText('Next step')
  assert.ok(await exists('[data-step-edge]'))
  assert.equal(await evaluate(() => document.querySelectorAll('.leaflet-map-pane').length), 1)
  await evaluate(() => history.back())
  await checkScreen('/facilities', 'Find Facilities')
  await evaluate(() => history.forward())
  await eventually(() => evaluate(() => location.pathname === '/navigation' &&
    document.querySelector('#start-node')?.value === ''), 'handoff consumed on forward navigation')
  const previous = await evaluate(() => performance.timeOrigin)
  await send('Page.reload')
  await eventually(() => evaluate((time) => time !== performance.timeOrigin &&
    document.querySelector('#start-node')?.value === '', previous), 'handoff cleared on reload')

  await click('nav a[href="/facilities"]')
  await checkScreen('/facilities', 'Find Facilities')
  await choose('#Airport', 'test-fictional')
  await choose('#Terminal', 'test-fictional-t2')
  await choose('#Floor', 'test-fictional-ground')
  await chooseFinderLocation('test-fictional-g0')
  await chooseFinderCategory('Fictional test amenity')
  await click('.finder-advanced summary')
  await choose('#facility-destination-terminal', 'test-fictional-t2')
  await choose('#facility-destination-floor', 'test-fictional-ground')
  await click('.finder-advanced summary')
  assert.ok((await textOf('.finder-advanced summary')).includes('Level 0'))
  await byText('Search')
  await eventually(() => bodyIncludes('No matching facilities'), 'no matching destination scope')
  assert.ok(!await bodyIncludes('Some airport facilities may be beyond security'))

  for (const [width, height, mobile] of [[1920, 1080, false], [360, 800, true], [390, 844, true]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile })
    await chooseFinderOrigin('entrance-a', mobile ? 'touch' : undefined)
    await checkFinderStatusLayout(mobile)
    await chooseFinderCategory('Entrance')
    if (mobile) await touch('.facility-search-action button')
    else await byText('Search')
    await eventually(() => bodyIncludes('Already here'), 'zero-cost finder result')
    assert.equal((await resultNames())[0], 'Passenger Entrance A')
  }
  await chooseFinderOrigin('gate-a')
  await click('input[value="eligible_departure"]')
  await click('input[type="checkbox"]')
  assert.equal(await simulationStatus(), 'Eligible departure · Screened')
  await chooseFinderCategory('Entrance')
  await byText('Search')
  await eventually(() => bodyIncludes('No reachable facilities found'), 'no screened-to-landside transition')
  assert.equal(finderRequests.at(-1).simulation.initial_screening_state, 'screened')
  console.log('Finder guest flow, groups, ranking, stale pagination, empty outcomes, simulation status, retry and one-time planner handoff passed at all four viewports.')
}

async function chromeAccountFlow() {
  const email = 'demo.traveller@example.test'
  const password = 'Temporary demo café 🛫 password'
  const { cookies: empty } = await send('Network.getCookies', { urls: [api] })
  assert.ok(!empty.some((item) => item.name === 'aeroguide_session'))
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: origin })
  await checkScreen('/login', 'Login')
  await click('main a[href="/register"]')
  await checkScreen('/register', 'Create your account')
  await fillAccount(email.toUpperCase(), password, 'Demo Traveller')
  await search('#confirm', 'different')
  await byText('Create Account')
  await eventually(() => bodyIncludes('The passwords do not match'), 'registration field validation')
  await search('#confirm', password)
  await click('[aria-label="Show password"]')
  assert.equal(await evaluate(() => document.querySelector('#password').type), 'text')
  await click('[aria-label="Hide password"]')
  assert.equal(await evaluate(() => document.querySelector('#password').type), 'password')
  await byText('Create Account')
  await checkScreen('/home', 'Welcome, Demo')
  const { cookies } = await send('Network.getCookies', { urls: [api] })
  const session = cookies.find((item) => item.name === 'aeroguide_session')
  assert.ok(session?.httpOnly && !session.secure && session.sameSite === 'Lax')
  assert.equal(session.domain, '127.0.0.1')
  assert.equal(session.path, '/')
  assert.equal(session.session, false)
  const lifetime = session.expires - Date.now() / 1000
  assert.ok(lifetime <= 28800 && lifetime > 28770, 'cookie lifetime is eight hours')
  assert.deepEqual(await evaluate(() => [document.cookie, localStorage.length, sessionStorage.length]), ['', 0, 0])

  await click('nav a[href="/facilities"]')
  await checkScreen('/facilities', 'Find Facilities')
  await chooseFinderOrigin()
  await chooseFinderCategory('Charging station')
  await byText('Search')
  await eventually(async () => (await resultNames()).includes('Charging Station A'), 'authenticated finder result')
  assert.deepEqual(await resultNames(), ['Charging Station A'])
  assert.equal(await simulationStatus(), 'Landside only · Unscreened')
  await click('[aria-label="View details for Charging Station A"]')
  assert.equal(await textOf(`${detailsPanel} header h3`), 'Charging Station A')
  await eventually(() => evaluate(() =>
    document.querySelector('.facility-details-panel img[src*="/charging-station.webp"]')?.naturalWidth > 0),
  'signed-in Finder photograph loads')
  await click(detailsClose)
  const beforeDirectHandoff = routeRequests
  await click('[aria-label="Navigate to Charging Station A"]')
  await eventually(() => evaluate((prefix) => location.pathname === '/navigation' &&
    document.querySelector('#start-node')?.value === prefix + 'facility-entrance-a' &&
    document.querySelector('#destination-node')?.value === prefix + 'facility-charging-west', prefix), 'direct Finder handoff')
  assert.equal(routeRequests, beforeDirectHandoff)
  await click('nav a[href="/home"]')
  await checkScreen('/home', 'Welcome, Demo')

  await click('main a[href="/navigation"]')
  await chooseBom()
  assert.equal(await evaluate(() => document.querySelectorAll('.leaflet-map-pane').length), 1)
  await choose('#start-node', prefix + 'facility-entrance-a')
  await choose('#destination-node', prefix + 'facility-gate-a')
  await find()
  await eventually(() => bodyIncludes('This destination requires the eligible'), 'login does not grant screening')
  await click('input[value="eligible_departure"]')
  await find()
  await checkRoute('5 min 40 sec', 5, 11)
  assert.ok(await bodyIncludes('Simulated checkpoints'))
  const beforeDetails = routeRequests
  await click(facilityMarker('cafe-west'))
  assert.equal(await textOf(`${detailsPanel} header h3`), 'Cafe A')
  await eventually(() => evaluate(() =>
    document.querySelector('.facility-details-panel img[src*="/cafe-interior.webp"]')?.naturalWidth > 0),
  'signed-in map photograph loads')
  assert.equal(await evaluate(() => document.querySelectorAll('[data-route-edge]').length), 11)
  await click(detailsClose)
  await checkRoute('5 min 40 sec', 5, 11)
  assert.equal(routeRequests, beforeDetails)
  await click(facilityMarker('cafe-west'))
  await evaluate(() => { history.back() })
  await checkScreen('/home', 'Welcome, Demo')
  assert.ok(!await exists('.leaflet-map-pane'))
  assert.ok(!await exists(detailsPanel))
  await evaluate(() => { history.forward() })
  await eventually(() => evaluate(() => location.pathname === '/navigation'), 'history forward')
  await chooseBom()
  assert.equal(await evaluate(() => document.querySelectorAll('.leaflet-map-pane').length), 1)

  await click('header summary')
  await click('.account-menu-panel a[href="/profile"]')
  await checkScreen('/profile', 'My Profile')
  await reloadAccountPage('/profile', 'My Profile')
  assert.ok(await bodyIncludes(email))
  holdPattern = /\/api\/auth\/me$/
  await evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await eventually(() => held, 'session check paused before logout')
  await click('header summary')
  await click('.account-menu-panel button')
  await checkScreen('/login', 'Login')
  await releaseHeld()
  await checkScreen('/login', 'Login')
  assert.ok(!await bodyIncludes(email))
  const { cookies: cleared } = await send('Network.getCookies', { urls: [api] })
  assert.ok(!cleared.some((item) => item.name === 'aeroguide_session'))
  const revoked = await fetch(`${api}/api/auth/me`, { headers: { Cookie: `aeroguide_session=${session.value}` } })
  assert.equal(revoked.status, 401)
  assert.equal((await revoked.json()).error.code, 'SESSION_REQUIRED')

  await fillAccount(email, 'incorrect password')
  await byText('Login')
  await eventually(() => bodyIncludes('Email or password is incorrect.'), 'invalid credentials shown')
  await fillAccount(email, password)
  await byText('Login')
  await checkScreen('/home', 'Welcome, Demo')
  await click('nav a[href="/profile"]')
  await checkScreen('/profile', 'My Profile')
  await byText('Logout')
  await checkScreen('/login', 'Login')

  await byText('Continue as Guest')
  await checkScreen('/home', 'Welcome to AeroGuide, guest')
  await reloadAccountPage('/home', 'Welcome to AeroGuide, guest')
  assert.deepEqual(await evaluate(() => [localStorage.getItem('aeroguide.guest'), localStorage.length, sessionStorage.length]),
    ['1', 1, 0])
  assert.ok(!await exists('nav a[href="/profile"]'))
  await send('Page.navigate', { url: `${origin}/profile` })
  await checkScreen('/login', 'Login')
  assert.ok(!await bodyIncludes(email))
  for (const [width, height, mobile] of [[1920, 1080, false], [360, 800, true], [390, 844, true]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
    await checkScreen('/login', 'Login')
    await click('main a[href="/register"]')
    await checkScreen('/register', 'Create your account')
    if (mobile) {
      assert.ok(await evaluate(() => [...document.querySelectorAll('.auth-panel button, .auth-panel input')]
        .every((item) => item.getBoundingClientRect().height >= 44)))
    }
    await byText('Continue as Guest')
    await checkScreen('/home', 'Welcome to AeroGuide, guest')
    await click('header a[href="/login"]')
    await checkScreen('/login', 'Login')
  }
  const { cookies: guest } = await send('Network.getCookies', { urls: [api] })
  assert.ok(!guest.some((item) => item.name === 'aeroguide_session'))
  console.log('Chrome authentication, cookie policy, profile refresh, history, logout revocation, guest restoration and responsive shell passed.')
}

async function checkCataloguePanels() {
  const base = api + '/api/airports/bom'
  const [facilities, categories] = await Promise.all([
    fetch(base + '/terminals/bom-t2/floors/bom-t2-l4/facilities').then((response) => response.json()),
    fetch(base + '/facility-categories').then((response) => response.json()),
  ])
  assert.equal(facilities.length, 41)
  assert.equal(categories.length, 28)
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]))
  const ratings = new Map([
    ['cafe-west', '4.2'], ['restaurant-a', '4.3'], ['food-court-a', '4.0'],
    ['bookshop-a', '4.1'], ['retail-a', '4.0'], ['duty-free-a', '4.2'], ['lounge-a', '4.4'],
  ])
  const initialRequests = routeRequests
  const start = prefix + 'facility-entrance-a'
  let photoPanels = 0
  await choose('#start-node', start)
  await click('input[value="eligible_departure"]')
  for (const facility of facilities) {
    const suffix = facility.id.slice((prefix + 'facility-').length)
    await click(facilityMarker(suffix))
    const detail = await evaluate((selector) => {
      const panel = document.querySelector(selector)
      const figure = panel.querySelector('.facility-details-body > .facility-photo')
      return {
        name: panel.querySelector('header h3').textContent,
        category: panel.querySelector('header p').textContent,
        description: panel.querySelector('.facility-details-body > p:not(.muted)').textContent,
        alt: figure.querySelector('img')?.alt ?? figure.querySelector('[role="img"]')?.getAttribute('aria-label'),
        photo: Boolean(figure.querySelector('img')),
        rating: panel.querySelector('.facility-rating .sr-only')?.textContent ?? '',
        label: panel.querySelector('.facility-rating strong')?.textContent ?? '',
      }
    }, detailsPanel)
    assert.equal(detail.name, facility.name)
    assert.equal(detail.category, categoryNames.get(facility.category_id))
    assert.ok(detail.description.trim().length >= 12 && detail.alt.trim().length >= 8, facility.id)
    assert.ok(detail.photo, facility.id)
    if (detail.photo) photoPanels++
    assert.equal(detail.rating, ratings.has(suffix) ? ratings.get(suffix) + ' out of 5 stars' : '', facility.id)
    assert.equal(detail.label, ratings.has(suffix) ? 'Illustrative rating' : '', facility.id)
    await click('.facility-details-actions .primary')
    assert.ok(!(await exists(detailsPanel)))
    assert.equal(await evaluate(() => document.querySelector('#destination-node').value), facility.id)
    assert.ok(await evaluate((start) => document.querySelector('#start-node').value === start &&
      document.querySelector('input[value="eligible_departure"]').checked &&
      !document.querySelector('.planner input[type="checkbox"]')?.checked &&
      document.querySelector('.planner select:has(option[value="fastest"])').value === 'fastest', start))
  }
  assert.equal(photoPanels, 41)
  assert.equal(routeRequests, initialRequests)
  await choose('#destination-node', prefix + 'facility-gate-a')
  await click(facilityMarker('cafe-west'))
  await click('.planner button[type="submit"]')
  await checkRoute('5 min 40 sec', 5, 11)
  assert.ok(!(await exists(detailsPanel)))
  await click(facilityMarker('cafe-west'))
  await click(facilityMarker('restaurant-a'))
  assert.equal(await textOf(detailsPanel + ' header h3'), 'Restaurant A')
  await key('Escape', 27)
  await eventually(async () => !await exists(detailsPanel), 'map Escape closes details')
  await eventually(() => evaluate(() => document.activeElement.title === 'Restaurant A'), 'marker focus restored')
  await checkRoute('5 min 40 sec', 5, 11)
  await click(facilityMarker('restaurant-a'))
  await choose('#Airport', 'test-fictional')
  await eventually(async () => !await exists(detailsPanel), 'airport change closes stale details')
  await chooseBom()
  await click('input[value="landside_only"]')
  console.log('All 41 catalogue panels and destinations, category coverage, seven ratings, route preservation, Find route dismissal and stale-context cleanup passed.')
}

async function checkPanelPhotos(width, mobile) {
  const retainedDimensions = {
    'departure-lounge': [960, 640], 'restaurant-seating': [960, 1444], washroom: [720, 480],
    espresso: [500, 334], 'grilled-cheese': [500, 584], 'chocolate-muffin': [360, 640],
    croissant: [500, 375], 'vegetable-rice': [500, 375],
  }
  const evidence = new Set([
    'boarding-gate-osaka', 'boarding-gate-muan', 'boarding-gate-nadi',
    'departure-lounge', 'public-seating-b', 'premium-lounge', 'cafe-interior', 'restaurant-seating',
    'washroom-women', 'washroom-accessible', 'baby-care', 'duty-free-shop', 'first-aid-room',
    'atm', 'currency-exchange', 'cappuccino', 'paneer-butter-masala',
  ])
  const data = await (await fetch(api + '/api/airports/bom/terminals/bom-t2/floors/bom-t2-l4/facilities')).json()
  const images = new Map()
  for (const entry of data) {
    const detail = facilityInformation({ airportId: 'bom', id: entry.id, categoryId: entry.category_id })
    const facility = entry.id.slice((prefix + 'facility-').length)
    for (const { id } of detail.images) images.set(id, [facility, null])
    for (const { name, image } of detail.menu) images.set(image.id, [facility, name])
  }
  assert.deepEqual([...images.keys()].sort(), Object.keys(photoCredits).sort())
  assert.equal(images.size, 42)
  for (const [id, [facility, dish]] of images) {
    await click(facilityMarker(facility))
    const selector = detailsPanel + ' img[src*="/' + id + '.webp"]'
    await eventually(() => exists(selector), 'photo element for ' + id)
    await evaluate((selector) => document.querySelector(selector).closest('figure').scrollIntoView({ block: 'center' }), selector)
    await eventually(() => evaluate((selector) => {
      const image = document.querySelector(selector)
      return image.complete && image.naturalWidth > 0
    }, selector), 'decoded photo for ' + id)
    const result = await evaluate((selector, mobile) => {
      const image = document.querySelector(selector)
      const panel = image.closest('.facility-details-panel')
      const box = image.getBoundingClientRect()
      const caption = image.nextElementSibling
      const item = image.closest('li')
      if (mobile) document.querySelector('nav a').focus()
      return {
        natural: [image.naturalWidth, image.naturalHeight],
        origin: new URL(image.currentSrc).origin,
        fit: getComputedStyle(image).objectFit,
        noUpscaling: Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight) <= 1,
        alt: image.alt, caption: caption.textContent,
        links: [...caption.querySelectorAll('a')].map((link) => [link.textContent, link.href]),
        item: item?.querySelector('h4')?.textContent ?? null,
        description: item?.querySelector('p')?.textContent ?? '',
        panelOK: mobile ? panel.matches('dialog:modal') && panel.contains(document.activeElement) : panel.matches('aside'),
        noOverflow: document.documentElement.scrollWidth === document.documentElement.clientWidth &&
          panel.querySelector('.facility-details-body').scrollWidth === panel.querySelector('.facility-details-body').clientWidth,
        maps: document.querySelectorAll('.leaflet-map-pane').length,
      }
    }, selector, mobile)
    const credit = photoCredits[id]
    if (retainedDimensions[id]) assert.deepEqual(result.natural, retainedDimensions[id])
    assert.equal(result.origin, origin)
    assert.equal(result.fit, 'contain')
    assert.equal(result.alt, credit.alt)
    assert.match(result.caption, /Representative image/)
    assert.ok(result.caption.includes(credit.modifications))
    const creditText = credit.creditTitle
      ? credit.creditTitle + ' from Wikimedia Commons by ' + credit.creator
      : credit.creator + ' · source'
    assert.deepEqual(result.links, [[creditText, credit.sourceUrl], [credit.license, credit.licenseUrl]])
    assert.equal(result.item, dish)
    assert.ok(result.panelOK && result.noOverflow && result.noUpscaling && result.maps === 1, id + ' at ' + width)
    if (id === 'espresso') assert.doesNotMatch(result.description, /chocolate/i)
    if (id === 'croissant' || id === 'gulab-jamun') {
      assert.ok((await textOf(detailsPanel)).includes('Sample menu and prices — for academic demonstration only.'))
      await click('.facility-menu-card summary')
      assert.ok(await exists('.facility-menu-card[open]'))
      assert.ok((await textOf('.facility-menu-card')).includes(id === 'croissant' ? '₹150' : '₹140'))
    }
    // Capture each photo at one laptop and one mobile size, plus key examples at the other sizes.
    if (screenshots && ([1366, 390].includes(width) || evidence.has(id))) {
      const figureInView = await evaluate((selector) => {
        const figure = document.querySelector(selector).closest('figure')
        const body = figure.closest('.facility-details-body')
        const panelBounds = body.getBoundingClientRect()
        if (figure.getBoundingClientRect().bottom > panelBounds.bottom - 8) {
          body.scrollTop += figure.getBoundingClientRect().bottom - panelBounds.bottom + 8
        }
        const bounds = figure.getBoundingClientRect()
        return bounds.top >= panelBounds.top - 1 && bounds.bottom <= panelBounds.bottom + 1
      }, selector)
      assert.ok(figureInView, 'screenshot includes the entire photograph and credit for ' + id)
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      await writeFile(join(screenshots, `c2-${width}-${id}.png`), Buffer.from(data, 'base64'))
    }
    await click(detailsClose)
    assert.ok(!(await exists(detailsPanel)))
  }
  console.log('All 42 photos, credits, menus and facility panel layout passed at ' + width + 'px.')
}

async function checkPhotoFallbacks() {
  failPhotos = true
  await send('Page.navigate', { url: origin + '/navigation' })
  await chooseBom()
  await click(facilityMarker('washroom-men-a'))
  await eventually(() => exists('.facility-details-panel svg[aria-label="Men\'s washroom category illustration"]'), 'facility photo fallback')
  await click(detailsClose)
  await click(facilityMarker('cafe-west'))
  for (const dish of ['espresso', 'cappuccino']) {
    await eventually(() => exists('.facility-details-panel svg[aria-label="Illustration of ' + dish + '"]'), dish + ' illustration')
  }
  await click(detailsClose)
  failPhotos = false
  console.log('Facility and menu photo failure fallbacks passed for the washroom, espresso and cappuccino.')
}

async function checkRoute(time, steps, lines) {
  await eventually(() => bodyIncludes(time), time)
  assert.equal(await evaluate(() => document.querySelectorAll('.steps li').length), steps)
  assert.equal(await evaluate(() => document.querySelectorAll('[data-route-edge]').length), lines)
}

async function checkEndpointAlignment() {
  const offset = await evaluate(() => {
    const line = document.querySelector('[data-route-edge="0"]')
    const point = line.getPointAtLength(0).matrixTransform(line.getScreenCTM())
    const rect = document.querySelector('.leaflet-endpoints-pane .start').getBoundingClientRect()
    return Math.hypot(point.x - rect.x - rect.width / 2, point.y - rect.y - rect.height / 2)
  })
  assert.ok(offset < 6, `Route and start marker differ by ${offset}px`)
}

async function releaseHeld() {
  const paused = held
  held = null
  try {
    await send('Fetch.continueRequest', { requestId: paused.requestId })
  } catch (error) {
    if (!/Invalid (InterceptionId|requestId)|not found/i.test(error.message)) throw error
  }
}

function routeRequest(start, destination, preference, eligibility) {
  return fetch(`${api}/api/airports/bom/routes/calculate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ start_node_id: prefix + start, destination_node_id: prefix + destination,
      preference, simulation: { eligibility, initial_screening_state: 'unscreened' } }),
  })
}

async function chromeDelhiFlow() {
  const del = 'del-t3-departures-facility-'
  const marker = (id) => `[data-map-facility="${del + id}"]`
  const assertLayout = async () => assert.ok(await evaluate(() =>
    document.documentElement.scrollWidth === document.documentElement.clientWidth &&
    document.querySelectorAll('.leaflet-container').length <= 1))
  const artwork = async (id) => eventually(() => evaluate((id) =>
    !!document.querySelector('.map-canvas[data-map-ready="true"] img[src*="' + id + '"]'), id), id)
  async function capture(name, element) {
    if (!screenshots) return
    if (element) await evaluate((selector) => document.querySelector(selector).scrollIntoView({ block: 'center' }), element)
    await delay(180)
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(screenshots, `delhi-${name}.png`), Buffer.from(data, 'base64'))
  }

  await send('Page.navigate', { url: origin + '/login' })
  await byText('Continue as Guest')
  await checkScreen('/home', 'Welcome to AeroGuide, guest')
  await click('nav a[href="/navigation"]')
  await choose('#Airport', 'del')
  await choose('#Terminal', 'del-t3')
  await choose('#Floor', 'del-t3-departures')
  await artwork('del-t3-departures.svg')
  assert.equal(await textOf('#Floor option:checked'), 'Departures demonstration area')
  assert.ok(await bodyIncludes('Academic demonstration map — illustrative layout, not to scale. Not intended for real-world airport navigation.'))

  for (const [width, height, mobile] of [[1366, 768, false], [1920, 1080, false], [360, 800, true], [390, 844, true]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: 2 })
    await byText('Fit floor')
    await assertLayout()
    if (width === 1366 || width === 390) await capture(`map-${width}`, '.map-stage')
    if (mobile) {
      await byText('Explore map')
      await markerBox()
      await pan(false)
      await byText('Fit floor')
      await pinch(marker('entrance-west'), marker('gate-e3'))
      await byText('Stop exploring')
    } else {
      await click('[aria-label="Zoom in"]')
      await pan(true)
      await click('[aria-label="Zoom out"]')
      await evaluate(() => document.querySelector('.map-canvas').focus())
      await key('ArrowLeft', 37)
    }
    await byText('Reset map')
    await eventually(() => exists(marker('cafe')), 'Delhi café marker')
    if (mobile) await touch(marker('cafe'))
    else {
      await evaluate((selector) => document.querySelector(selector).focus(), marker('cafe'))
      await key('Enter', 13)
    }
    await eventually(() => exists(detailsPanel), 'Delhi café details')
    assert.equal(await textOf(`${detailsPanel} h3`), 'East Hall Café')
    assert.equal(await textOf('.facility-rating strong'), 'Illustrative rating')
    assert.equal(await exists('dialog.facility-details-sheet[open]'), mobile)
    assert.ok((await textOf(detailsPanel)).includes('Sample menu and prices — for academic demonstration only.'))
    assert.ok((await textOf('.facility-credit')).includes('source'))
    assert.ok((await textOf('.facility-photo figcaption')).includes('Representative image'))
    if (width === 1366 || width === 390) {
      await capture(`cafe-${width}`, detailsPanel)
      await click('.facility-menu-card summary')
      await evaluate(() => document.querySelector('.facility-menu-card').scrollIntoView({ block: 'nearest' }))
      assert.ok((await textOf('.facility-menu-card[open]')).includes('₹180'))
      await capture(`cafe-menu-${width}`)
    }
    await key('Escape', 27)
    await eventually(async () => !await exists(detailsPanel), 'Escape closes Delhi details')
    console.log(`Delhi ${width}×${height} map, controls and café panel passed`)
  }

  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false })
  await send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await byText('Fit floor')
  for (const [id, heading, price] of [['restaurant', 'Cross-Concourse Restaurant', '₹320'],
    ['food-court', 'East Concourse Food Court', '₹290'], ['retail', 'Cross-Concourse Travel Shop', null]]) {
    await click(marker(id))
    await eventually(() => exists(detailsPanel), heading)
    assert.equal(await textOf(`${detailsPanel} h3`), heading)
    assert.equal(await textOf('.facility-rating strong'), 'Illustrative rating')
    if (id !== 'food-court') await capture(id, detailsPanel)
    if (price) {
      await click('.facility-menu-card summary')
      assert.ok((await textOf('.facility-menu-card[open]')).includes(price))
      if (id === 'restaurant') {
        await evaluate(() => document.querySelector('.facility-menu-card').scrollIntoView({ block: 'nearest' }))
        await capture('restaurant-menu')
      }
    } else {
      assert.ok((await textOf('.facility-credit')).includes('Donald Trung Quoc Don'))
    }
    await click(detailsClose)
  }
  await choose('#start-node', del + 'entrance-west')
  await choose('#destination-node', del + 'gate-e3')
  await click('input[value="eligible_departure"]')
  await byText('Find route')
  await eventually(() => exists('[data-route-edge]'), 'Delhi route across both concourses')
  await byText('Next step')
  await eventually(() => exists('[data-step-edge]'), 'Delhi step highlight')
  await capture('route', '.map-stage')
  await choose('#Airport', 'bom')
  await artwork('bom-t2-l4.svg')
  assert.ok(!(await exists('[data-route-edge], [data-step-edge], .facility-details-panel')))
  assert.equal(await evaluate(() => document.querySelector('#start-node').value), '')
  await capture('comparison-mumbai', '.map-stage')

  await click('nav a[href="/facilities"]')
  await checkScreen('/facilities', 'Find Facilities')
  await choose('#Airport', 'del')
  await chooseFinderLocation(del + 'entrance-east', 'East Entrance')
  await chooseFinderCategory('Cafe')
  await byText('Search')
  await eventually(async () => (await resultNames()).includes('East Hall Café'), 'Delhi café Finder')
  assert.deepEqual(await resultNames(), ['East Hall Café'])
  await capture('finder', '.facility-card')
  await click('[aria-label="View details for East Hall Café"]')
  await eventually(() => exists(detailsPanel), 'Finder café details')
  const beforeHandoff = routeRequests
  await click('.facility-details-actions .primary')
  await eventually(() => evaluate((id) => location.pathname === '/navigation' &&
    document.querySelector('#destination-node')?.value === id, del + 'cafe'), 'Delhi navigation handoff')
  assert.ok(!(await exists(detailsPanel)))
  assert.equal(routeRequests, beforeHandoff)
  await byText('Find route')
  await eventually(() => exists('[data-route-edge]'), 'manually confirmed Delhi Finder route')

  await send('Network.clearBrowserCookies')
  await evaluate(() => localStorage.clear())
  await send('Page.navigate', { url: origin + '/register' })
  await checkScreen('/register', 'Create your account')
  await fillAccount(`delhi-${Date.now()}@example.test`, 'Temporary Delhi smoke password', 'Delhi Traveller')
  await byText('Create Account')
  await checkScreen('/home', 'Welcome, Delhi')
  await click('nav a[href="/navigation"]')
  await choose('#Airport', 'del')
  await artwork('del-t3-departures.svg')
  await assertLayout()
  console.log('Delhi menu and photo credits, route and step overlay, Mumbai switch, Finder handoff and authenticated Delhi passed')
}

async function chromeDelhiChargingFlow() {
  const del = 'del-t3-departures-facility-'
  const mapMarker = (id) => `[data-map-facility="${del + id}"]`
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: origin + '/login' })
  await byText('Continue as Guest')
  await checkScreen('/home', 'Welcome to AeroGuide, guest')
  await click('nav a[href="/navigation"]')
  await choose('#Airport', 'del')
  await eventually(() => exists('.map-canvas[data-map-ready="true"] img[src*="del-t3-departures.svg"]'), 'updated Delhi map')
  for (const id of ['landside-charging', 'washroom-accessible', 'water-public', 'public-seating', 'atm', 'information']) {
    await eventually(() => evaluate((selector) =>
      !!document.querySelector(selector)?.getClientRects().length, mapMarker(id)), 'visible marker ' + id)
  }
  const checkChargingDetails = async () => {
    await eventually(() => evaluate((selector) =>
      !!document.querySelector(selector + ' img[src*="charging-station.webp"]')?.naturalWidth, detailsPanel), 'charging photograph')
    assert.equal(await textOf(`${detailsPanel} h3`), 'Landside Charging Station')
    assert.ok((await textOf(detailsPanel)).includes('A location labelled as a charging point in the demonstration.'))
    assert.ok((await textOf(detailsPanel)).includes('Representative image'))
    assert.equal(await evaluate((selector) => document.querySelectorAll(selector + ' .facility-credit a').length, detailsPanel), 2)
  }
  await click(mapMarker('landside-charging'))
  await checkChargingDetails()
  await click(detailsClose)
  await click('nav a[href="/facilities"]')
  await choose('#Airport', 'del')
  await chooseFinderLocation(del + 'entrance-west', 'West Entrance')
  await chooseFinderCategory('Charging station')
  await byText('Search')
  await eventually(async () => (await resultNames()).includes('Landside Charging Station'), 'landside charging result')
  assert.deepEqual(await resultNames(), ['Landside Charging Station'])
  assert.equal(await simulationStatus(), 'Landside only · Unscreened')
  await click('input[value="eligible_departure"]')
  await byText('Search')
  await eventually(async () => (await resultNames()).length === 2, 'eligible charging results')
  assert.deepEqual(await resultNames(), ['Landside Charging Station', 'West Pier Charging Station'])
  assert.equal(await simulationStatus(), 'Eligible departure · Unscreened')
  await click('[aria-label="View details for Landside Charging Station"]')
  await checkChargingDetails()
  const before = routeRequests
  await click('.facility-details-actions .primary')
  await eventually(() => evaluate((id) => location.pathname === '/navigation' &&
    document.querySelector('#destination-node')?.value === id, del + 'landside-charging'), 'charging handoff')
  assert.ok(!(await exists(detailsPanel)))
  assert.equal(routeRequests, before)
  assert.ok(await exists('input[value="eligible_departure"]:checked'))
  await byText('Find route')
  await eventually(() => exists('[data-route-edge]'), 'manually confirmed landside route')
  assert.ok(!(await bodyIncludes('Simulated checkpoints ·')))
  console.log('Delhi charging map, credits, landside and eligible Finder results, essential facility markers and manual-confirmation handoff passed.')
}

async function runSmoke() {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Network.setCacheDisabled', { cacheDisabled: true })
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
  await send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: 'denied', origin })
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__gpsCalls=0; const original=navigator.geolocation.getCurrentPosition.bind(navigator.geolocation); navigator.geolocation.getCurrentPosition=(...args)=>{window.__gpsCalls++;return original(...args)};',
  })

  if (delhiChargingOnly) {
    await chromeDelhiChargingFlow()
    assert.deepEqual(external, [])
    assert.deepEqual(browserErrors, [])
    return
  }

  if (delhiOnly) {
    await chromeDelhiFlow()
    assert.deepEqual(external, [])
    assert.deepEqual(browserErrors, [])
    console.log('Delhi smoke passed without external HTTP requests or uncaught browser errors.')
    return
  }

  if (focusedPhotos) {
    await send('Page.navigate', { url: origin + '/login' })
    await byText('Continue as Guest')
    await chromeFacilityFlow()
    for (const [width, height, mobile] of [[1366, 768, false], [1920, 1080, false], [360, 800, true], [390, 844, true]]) {
      await startAtViewport(width, height, mobile)
      if (width === 1366) await checkCataloguePanels()
      await checkPanelPhotos(width, mobile)
    }
    await checkPhotoFallbacks()
    assert.deepEqual(external, [])
    assert.deepEqual(browserErrors, [])
    console.log('Focused facility smoke passed without external HTTP requests or uncaught browser errors.')
    return
  }

  await chromeAccountFlow()
  await chromeFacilityFlow()
  await startAtViewport(1366, 768, false)
  await checkCataloguePanels()
  await checkPanelPhotos(1366, false)
  const mapWidth = () => evaluate(() => document.querySelector('.map-canvas').clientWidth)
  const originalWidth = await mapWidth()
  for (const [width, height] of [[1920, 1080], [1366, 768]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await eventually(() => evaluate((wanted) => innerWidth === wanted, width), 'desktop resize')
    await checkLayout(width, false)
    await checkArtworkAnchors()
    if (width === 1920) await checkPanelPhotos(width, false)
    assert.equal((await mapWidth()) > originalWidth, width === 1920)
  }
  const markerSize = () => evaluate(() => document.querySelector('[title="Passenger Entrance A"]').getBoundingClientRect().x)
  const baseline = await markerSize()
  await click('[aria-label="Zoom in"]')
  await eventually(async () => await markerSize() !== baseline, 'map zoom changes projection')
  await click('[aria-label="Zoom out"]')
  await pan(true)
  await byText('Fit floor')
  await evaluate(() => document.querySelector('.map-canvas').focus())
  assert.ok(await evaluate(() => document.activeElement.classList.contains('map-canvas')))
  const keyedBaseline = await markerSize()
  await key('ArrowRight', 39)
  await eventually(async () => await markerSize() !== keyedBaseline, 'map keyboard pan')
  await byText('Reset map')
  await choose('[aria-label="Map facility filter"]', 'Amenities')
  await eventually(async () => !(await exists('[title="Passenger Entrance A"]')), 'facility filter hides marker')
  assert.ok(await exists('#start-node option[value="bom-t2-l4-demo-facility-entrance-a"]'))
  await choose('[aria-label="Map facility filter"]', '')
  await eventually(() => exists('[title="Passenger Entrance A"]'), 'restore marker')
  const beforeMarkerSelection = routeRequests
  await evaluate(() => document.querySelector('[title="Demo Boarding Gate A"]').focus())
  await key('Enter', 13)
  await eventually(() => exists('[title="Demo Boarding Gate A"][aria-pressed="true"]'), 'keyboard selects the gate marker')
  assert.equal(await evaluate(() => document.activeElement.getAttribute('aria-label')), 'Close location details')
  await click('.facility-details-actions .primary')
  await eventually(() => evaluate((id) => document.querySelector('#destination-node').value === id,
    prefix + 'facility-gate-a'), 'marker destination selection')
  assert.equal(routeRequests, beforeMarkerSelection)
  assert.ok(!await exists('.facility-details-panel'))
  assert.ok(await evaluate(() => document.querySelector('input[value="landside_only"]').checked))
  const marker = await evaluate(() => {
    const marker = document.querySelector('[title="Passenger Entrance A"]')
    marker.scrollIntoView({ block: 'center' })
    const box = marker.getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  })
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...marker, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...marker, button: 'left', clickCount: 1 })
  await byText('Set as start')
  await eventually(() => evaluate((id) => document.querySelector('#start-node').value === id, prefix + 'facility-entrance-a'), 'select start from marker')
  await byText('Use current location')
  assert.ok(await bodyIncludes('Indoor positioning is unavailable'))
  await byText('Choose manually')
  assert.equal(await evaluate(() => document.activeElement.id), 'start-node-search')
  assert.equal(await evaluate(() => window.__gpsCalls), 0)
  await search('#destination-node-search', 'Gate A')
  assert.ok(await evaluate(() => [...document.querySelector('#destination-node').options].some((o) => o.text.includes('Screened area'))))
  await choose('#destination-node', prefix + 'facility-gate-a')
  await find()
  await eventually(() => bodyIncludes('This destination requires the eligible'), 'ineligible gate rejection')
  await click('input[value="eligible_departure"]')
  await find()
  await checkRoute('5 min 40 sec', 5, 11)
  await checkEndpointAlignment()
  await byText('Next step')
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('[data-step-edge]')].map((x) => +x.dataset.stepEdge)), [0, 1, 2, 3, 4, 5])
  assert.equal(await evaluate(() => document.querySelector('[data-route-edge]').getAttribute('stroke')), '#1D4ED8')
  assert.equal(await evaluate(() => document.querySelector('[data-step-edge]').getAttribute('stroke')), '#6D28D9')
  await byText('Next step')
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('[data-step-edge]')].map((x) => +x.dataset.stepEdge)), [6])
  await byText('Previous step')
  assert.equal(await evaluate(() => document.querySelectorAll('[data-step-edge]').length), 6)
  await byText('Swap')
  assert.ok(!(await exists('[data-route-edge]')))
  assert.ok(await evaluate(() => document.querySelector('button.primary').disabled))
  await click('input[type="checkbox"]')
  await find()
  await eventually(() => bodyIncludes('No permitted route connects'), 'swapped direction rejected')
  await byText('Swap')
  await choose('#destination-node', prefix + 'landside-west')
  failRoute = true
  await find()
  await eventually(() => bodyIncludes('Cannot reach the local'), 'route network error')
  await find()
  await checkRoute('0 min 15 sec', 3, 1)
  await checkEndpointAlignment()
  await clear()
  assert.ok(!(await exists('[data-route-edge], [data-step-edge], .steps')))
  await choose('#destination-node', prefix + 'facility-entrance-a')
  await find()
  await checkRoute('0 min 00 sec', 1, 0)
  assert.ok(await bodyIncludes('already at Passenger Entrance A'))
  await choose('#destination-node', prefix + 'landside-west')
  holdPattern = /\/routes\/calculate$/
  await find()
  await eventually(() => held, 'paused stale route')
  await choose('#destination-node', prefix + 'facility-gate-f')
  await releaseHeld()
  await delay(160)
  assert.ok(!(await exists('.steps, [data-route-edge]')), 'stale response restored the route')
  for (const [preference, code] of [['step_free', 'NO_ROUTE_FOR_PREFERENCE'], ['shortest_distance', 'DISTANCE_UNAVAILABLE']]) {
    const response = await routeRequest('entrance-a', 'landside-west', preference, 'landside_only')
    assert.equal(response.status, 409)
    assert.equal((await response.json()).error.code, code)
  }
  assert.ok(await evaluate(() => [...document.querySelectorAll('option')].filter((o) =>
    ['step_free', 'shortest_distance'].includes(o.value)).every((o) => o.disabled)))
  console.log('Desktop 1366×768 and 1920×1080: layout, mouse, keyboard map pan, fit/reset/resize, markers, search, gate A, landside, steps, swap, stale route, zero-edge and recovery passed.')

  holdPattern = /test-fictional-upper\/navigation-nodes$/
  await choose('#Airport', 'test-fictional')
  await choose('#Terminal', 'test-fictional-t2')
  await choose('#Floor', 'test-fictional-ground')
  await choose('#start-node', 'test-fictional-g0')
  await choose('#Floor', 'test-fictional-upper')
  await eventually(() => held, 'paused floor request')
  await choose('#Floor', 'test-fictional-ground')
  await eventually(() => exists('.leaflet-map-pane'), 'returned ground map')
  await releaseHeld()
  await delay(160)
  assert.equal(await evaluate(() => document.querySelector('#Floor').value), 'test-fictional-ground')
  assert.ok(!await evaluate(() => [...document.querySelector('#destination-node').options].some((o) => o.text.includes('upper-floor amenity'))))
  await choose('#Floor', 'test-fictional-upper')
  await choose('#destination-node', 'test-fictional-amenity')
  await find()
  await eventually(() => bodyIncludes('0 min 35 sec'), 'fixture fastest escalator')
  await eventually(() => exists('[data-route-edge="0"]'), 'fixture ground landing')
  assert.equal(await evaluate(() => document.querySelector('[data-route-edge="0"]').tagName), 'path')
  await byText('Next step')
  await eventually(() => evaluate(() => document.querySelector('#Floor').value === 'test-fictional-upper' &&
    document.querySelectorAll('.leaflet-map-pane').length === 1), 'fixture upper floor and map remount')
  assert.ok(await exists('[data-step-edge="0"]'))
  assert.ok(await bodyIncludes('Take the escalator to level 1.'))
  await choose('#Floor', 'test-fictional-ground')
  await eventually(() => exists('[data-route-edge="0"]'), 'route retained when viewing ground floor')
  assert.ok(await bodyIncludes('0 min 35 sec'))
  await choose('select:has(option[value="step_free"])', 'step_free')
  await find()
  await eventually(() => bodyIncludes('0 min 50 sec'), 'fixture step-free elevator')
  assert.ok(await bodyIncludes('Take the elevator to level 1.'))
  await chooseBom()
  assert.ok(!(await exists('.steps')))
  assert.equal(await evaluate(() => document.querySelector('#start-node').value), '')
  console.log('Fictional airport: delayed floor response, clean map remount, escalator/elevator landings, instruction floor switch, retained itinerary and airport reset passed.')

  for (const [width, height] of [[360, 800], [390, 844]]) {
    await startAtViewport(width, height, true)
    await checkPanelPhotos(width, true)
    assert.ok(await evaluate(() => matchMedia('(pointer: coarse)').matches))
    await click('[aria-controls="planner-body"]')
    await eventually(() => evaluate(() => getComputedStyle(document.getElementById('planner-body')).display === 'none'),
      'collapse mobile planner')
    await evaluate(() => window.scrollTo(0, 0))
    await byText('Explore map')
    assert.ok(await exists('.map-canvas.leaflet-container[data-exploring="true"]'))
    await pan(false)
    await byText('Fit floor')
    await pinch()
    await byText('Stop exploring')
    assert.ok(await exists('.map-canvas.leaflet-container[data-exploring="false"]'))
    await eventually(async () => !(await exists('.map-canvas.leaflet-touch-drag')), 'page scroll mode restores after exploring')
    await byText('Fit floor')
    const beforeTouch = routeRequests
    await touch('[title="Charging Station A"]')
    await eventually(() => exists('[title="Charging Station A"][aria-pressed="true"]'), 'touch selects the charging marker')
    assert.equal(await evaluate(() => document.querySelector('.facility-detail h3')?.textContent), 'Charging Station A')
    assert.equal(routeRequests, beforeTouch)
    await click('[aria-label="Close location details"]')
    await click('[aria-controls="planner-body"]')
    await choose('#start-node', prefix + 'facility-entrance-b')
    await choose('#destination-node', prefix + 'facility-gate-f')
    await click('input[value="eligible_departure"]')
    await find()
    await eventually(() => bodyIncludes('5 min 40 sec'), 'mobile gate F route')
    assert.ok(await exists('[data-route-edge]'))
    await byText('Next step')
    await eventually(() => exists('[data-step-edge]'), 'mobile step highlight')
    await checkLayout(width, true)
    await clear()
    assert.ok(!(await exists('[data-route-edge]')))
    console.log(`Chrome mobile emulation ${width}×${height}: touch pan and pinch, Explore Map, route and instructions, control targets and overflow passed.`)
  }
  await checkPhotoFallbacks()
  const liveCatalog = await (await fetch(`${api}/api/airports`)).json()
  soloAirportResponse = liveCatalog.filter((item) => item.id === 'bom')
  assert.equal(soloAirportResponse.length, 1)
  await send('Page.navigate', { url: `${origin}/navigation?catalog=single` })
  await eventually(() => evaluate(() => location.search === '?catalog=single' &&
    document.querySelector('#Airport')?.options.length === 1 &&
    document.querySelector('#Airport')?.value === 'bom' && document.querySelector('#Terminal')?.value === 'bom-t2' &&
    document.querySelector('#Floor')?.value === 'bom-t2-l4' &&
    !!document.querySelector('.map-canvas[data-map-ready="true"] .leaflet-artwork-pane img')),
  'automatic airport, terminal and floor selection')
  console.log('A singleton catalog auto-selected the actual BOM identity, Terminal 2 and Level 4 and opened the map.')

  await send('Page.navigate', { url: `${origin}/navigation?inspect-map=1` })
  await eventually(() => exists('.map-canvas[data-map-ready="true"] .leaflet-graph-pane svg path'), 'explicit development graph overlay')
  failArtwork = true
  await send('Page.navigate', { url: `${origin}/navigation?fallback=1` })
  await eventually(async () => await bodyIncludes('Legacy demonstration schematic') &&
    await exists('.map-canvas[data-map-ready="true"] .leaflet-graph-pane svg path'), 'compatible legacy fallback')
  assert.equal(await evaluate(() => document.querySelectorAll('.leaflet-map-pane').length), 1)
  failArtwork = false

  const floorRecords = await (await fetch(`${api}/api/airports/bom/terminals/bom-t2/floors`)).json()
  overrideFloor = floorRecords.map((floor) => ({ ...floor, map_asset_key: 'unregistered-artwork' }))
  await send('Page.navigate', { url: `${origin}/navigation?asset=missing` })
  await eventually(() => bodyIncludes('Map unavailable for this floor'), 'unknown floor asset rejected')
  await choose('#start-node', prefix + 'facility-entrance-a')
  await choose('#destination-node', prefix + 'landside-west')
  await find()
  await checkRoute('0 min 15 sec', 3, 0)
  assert.ok(!await exists('.leaflet-map-pane'), 'unavailable art leaves no stale map or overlays')
  console.log('Map artwork, facility anchor alignment, development overlay, compatible legacy fallback and text-only missing-map routing passed.')
  assert.deepEqual(external, [])
  assert.deepEqual(browserErrors, [])
  console.log('Non-loopback requests blocked throughout; app attempted no external HTTP requests. No uncaught browser errors.')
}

try {
  await runSmoke()
} catch (error) {
  console.error('Browser exceptions:', browserErrors)
  console.error('Workspace status:', await evaluate(() => document.body.innerText.slice(0, 1700)))
  throw error
} finally {
  await Promise.race([send('Browser.close').catch(() => {}), delay(500)])
  socket.close()
}
