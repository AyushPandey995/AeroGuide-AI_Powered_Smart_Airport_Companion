import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

// Connect to a disposable Chrome profile started by the local verification harness.
const debugging = process.argv[2]
const origin = 'http://127.0.0.1:5173'
const api = 'http://127.0.0.1:8000'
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

function send(method, params = {}) {
  const id = ++serial
  return new Promise((resolve, reject) => {
    responses.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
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
  const { requestId, request } = message.params
  const url = new URL(request.url)
  const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (!isLoopback && ['http:', 'https:'].includes(url.protocol)) {
    external.push(request.url)
    void send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
  } else if (soloAirportResponse && url.origin === api && url.pathname === '/api/airports' && request.method === 'GET') {
    void send('Fetch.fulfillRequest', {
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
    void send('Fetch.failRequest', { requestId, errorReason: 'ConnectionReset' })
  } else {
    void send('Fetch.continueRequest', { requestId })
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
    await send('Input.dispatchKeyEvent', { type, key: name, windowsVirtualKeyCode: code })
  }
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

async function pinch() {
  const { x, y } = await markerBox(false)
  const distance = () => evaluate(() => Math.abs(
    document.querySelector('[title="Passenger Entrance A"]').getBoundingClientRect().x -
    document.querySelector('[title="Demo Boarding Gate A"]').getBoundingClientRect().x,
  ))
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
  await eventually(() => exists('.leaflet-graph-pane svg'), 'BOM Leaflet SVG')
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
  await evaluate(() => { history.back() })
  await checkScreen('/home', 'Welcome, Demo')
  assert.ok(!await exists('.leaflet-map-pane'))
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

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
  await send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: 'denied', origin })
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__gpsCalls=0; const original=navigator.geolocation.getCurrentPosition.bind(navigator.geolocation); navigator.geolocation.getCurrentPosition=(...args)=>{window.__gpsCalls++;return original(...args)};',
  })

  await chromeAccountFlow()
  await startAtViewport(1366, 768, false)
  const mapWidth = () => evaluate(() => document.querySelector('.map-canvas').clientWidth)
  const originalWidth = await mapWidth()
  for (const [width, height] of [[1920, 1080], [1366, 768]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await eventually(() => evaluate((wanted) => innerWidth === wanted, width), 'desktop resize')
    await checkLayout(width, false)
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
  const liveCatalog = await (await fetch(`${api}/api/airports`)).json()
  soloAirportResponse = liveCatalog.filter((item) => item.id === 'bom')
  assert.equal(soloAirportResponse.length, 1)
  await send('Page.navigate', { url: `${origin}/navigation?catalog=single` })
  await eventually(() => evaluate(() => location.search === '?catalog=single' &&
    document.querySelector('#Airport')?.options.length === 1 &&
    document.querySelector('#Airport')?.value === 'bom' && document.querySelector('#Terminal')?.value === 'bom-t2' &&
    document.querySelector('#Floor')?.value === 'bom-t2-l4' && !!document.querySelector('.leaflet-graph-pane svg')),
  'automatic airport, terminal and floor selection')
  console.log('A singleton catalog auto-selected the actual BOM identity, Terminal 2 and Level 4 and opened the map.')
  assert.deepEqual(external, [])
  assert.deepEqual(browserErrors, [])
  console.log('Non-loopback requests blocked throughout; app attempted no external HTTP requests. No uncaught browser errors.')
} catch (error) {
  console.error('Browser exceptions:', browserErrors)
  console.error('Workspace status:', await evaluate(() => document.body.innerText.slice(0, 1700)))
  throw error
} finally {
  await Promise.race([send('Browser.close').catch(() => {}), delay(500)])
  socket.close()
}
