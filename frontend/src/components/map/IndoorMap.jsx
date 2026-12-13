import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import MapControls from './MapControls.jsx'
import MapLegend from './MapLegend.jsx'
import { floorRouteSegments } from './schematic.js'
import { createFacilityPictogram, facilityGroups, facilityIcon } from './facilityIcons.js'
import { placeMapLabels } from './mapLabels.js'
import { mapRouteStyle } from './mapRouteStyle.js'
import { createMapCoordinates } from './mapCoordinates.js'
import { getFloorMap } from './mapCatalog.js'
import { demonstrationDisclaimer } from './mapAssets.js'

const fitOptions = { padding: [24, 24], animate: false }

function marker(point, content, variant, options = {}) {
  const badge = document.createElement('span')
  badge.className = `marker-badge ${variant}`
  badge.append(content)
  badge.setAttribute('aria-hidden', 'true')
  return L.marker(point, {
    ...options,
    icon: L.divIcon({ className: 'map-marker', html: badge, iconSize: [28, 28], iconAnchor: [14, 14] }),
  })
}

function textLabel(text) {
  const label = document.createElement('span')
  label.textContent = text
  return label
}

function drawConnections(layer, nodes, edges, { toMapPoint, toSvgPoint }) {
  const directed = new Set(edges.map((item) => JSON.stringify([item.from_node_id, item.to_node_id])))
  const drawn = new Set()
  for (const edge of edges) {
    const start = nodes.get(edge.from_node_id)
    const end = nodes.get(edge.to_node_id)
    if (!start || !end) continue
    const pair = JSON.stringify([start.id, end.id].sort())
    if (drawn.has(pair)) continue
    drawn.add(pair)
    const checkpoint = edge.kind === 'checkpoint'
    L.polyline([toMapPoint(start), toMapPoint(end)], {
      pane: 'graph', interactive: false, color: checkpoint ? '#B45309' : '#94A3B8',
      opacity: checkpoint ? 0.8 : 0.65, weight: 2, dashArray: checkpoint ? '5 5' : null,
    }).addTo(layer)
    if (!directed.has(JSON.stringify([end.id, start.id]))) {
      const arrow = textLabel('➤')
      const [sx, sy] = toSvgPoint(start)
      const [ex, ey] = toSvgPoint(end)
      const angle = Math.atan2(ey - sy, ex - sx)
      arrow.style.transform = `rotate(${angle}rad)`
      L.marker(toMapPoint({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }), {
        pane: 'graph', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'direction-arrow', html: arrow, iconSize: [14, 14] }),
      }).addTo(layer)
    }
  }
}

function drawRouteSegment(layer, segment, active, toMapPoint, zoom) {
  const { edge, index, points } = segment
  const { color, casing, weight } = mapRouteStyle(zoom, active)
  const pane = active ? 'instruction' : 'route'
  let feature
  if (points.length === 2) {
    const coordinates = points.map(toMapPoint)
    L.polyline(coordinates, { pane, interactive: false, color: '#FFFFFF', weight: casing }).addTo(layer)
    feature = L.polyline(coordinates, { pane, interactive: false, color, weight })
  } else {
    feature = L.circleMarker(toMapPoint(points[0]), { pane, radius: active ? 14 : 11,
      fill: false, color, weight: 4, dashArray: '4 3' })
    feature.bindTooltip(textLabel(`Floor connection · ${edge.kind}`))
  }
  feature.addTo(layer).getElement()?.setAttribute(active ? 'data-step-edge' : 'data-route-edge', index)
}

function drawStepDirection(layer, segments, toMapPoint, zoom) {
  const lines = segments.filter(({ points }) => points.length === 2).map(({ points }) => {
    const [start, end] = points.map(toMapPoint)
    const delta = [end[0] - start[0], end[1] - start[1]]
    return { start, end, delta, length: Math.hypot(...delta) }
  }).sort((a, b) => b.length - a.length)
  if (!lines.length || zoom < 0) return
  const { start, end, delta, length } = lines[0]
  if (length < 30) return
  const [dy, dx] = delta.map((part) => part / length)
  const middle = start.map((part, axis) => (part + end[axis]) / 2)
  const [y, x] = middle
  L.polyline([[y - 4 * dy + 3 * dx, x - 4 * dx - 3 * dy], middle,
    [y - 4 * dy - 3 * dx, x - 4 * dx + 3 * dy]], {
    pane: 'instruction', interactive: false, color: '#FFFFFF', weight: Math.min(2, 2 ** zoom),
  }).addTo(layer).getElement()?.setAttribute('data-step-direction', '')
}

function UnavailableMap() {
  return <section className="panel map-placeholder" aria-labelledby="map-title">
    <h2 id="map-title">Indoor map</h2>
    <p role="status">Map unavailable for this floor. You can still plan a route, read text directions and find facilities.</p>
  </section>
}

export default function IndoorMap({ airportId, terminalId, graph, floor, ...props }) {
  const asset = useMemo(() => getFloorMap({ airportId, terminalId, floorId: floor.id }, floor, graph),
    [airportId, terminalId, floor, graph])
  if (!asset) return <UnavailableMap />
  return <FloorMap key={JSON.stringify([airportId, terminalId, floor.id, asset.url, asset.version, asset.graphRevision])}
    asset={asset} graph={graph} floor={floor} {...props} />
}

function FloorMap({ asset, ...props }) {
  const [artworkFailed, setArtworkFailed] = useState(false)
  const onArtworkError = useCallback(() => setArtworkFailed(true), [])
  if (artworkFailed && !asset.allowLegacyFallback) return <UnavailableMap />
  return <MapCanvas key={artworkFailed ? 'legacy' : 'artwork'} asset={asset} legacy={artworkFailed}
    onArtworkError={onArtworkError} {...props} />
}

function MapCanvas({ asset, legacy, onArtworkError, graph, options, floor, route, step, start, destination, onStart, onDestination }) {
  const element = useRef(null)
  const instance = useRef(null)
  const controlsElement = useRef(null)
  const [selectedKey, setSelected] = useState(null)
  const [filter, setFilter] = useState('')
  const [exploring, setExploring] = useState(false)
  const [artworkReady, setArtworkReady] = useState(legacy)
  const coordinates = useMemo(() => createMapCoordinates(asset.width, asset.height), [asset.width, asset.height])
  const { toMapPoint, bounds, panBounds } = coordinates
  const inspectGraph = import.meta.env.DEV && new URLSearchParams(window.location.search).get('inspect-map') === '1'
  const selected = options.find((item) => item.key === selectedKey)
  const segments = useMemo(() => floorRouteSegments(route, floor.id), [route, floor.id])
  const fit = () => instance.current?.map.fitBounds(bounds, fitOptions)

  useEffect(() => {
    const map = L.map(element.current, {
      crs: L.CRS.Simple, renderer: L.svg(), minZoom: -4, maxZoom: 2, zoomSnap: 0.25,
      maxBounds: panBounds, zoomControl: false, attributionControl: false,
      zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false,
    })
    for (const [name, order] of [['artwork', 250], ['graph', 350], ['route', 410], ['instruction', 420], ['endpoints', 625]]) {
      map.createPane(name).style.zIndex = order
    }
    const layers = Object.fromEntries(['base', 'route', 'instruction', 'endpoints']
      .map((key) => [key, L.layerGroup().addTo(map)]))
    instance.current = { map, layers }
    map.fitBounds(bounds, fitOptions)
    const artwork = legacy ? null : L.imageOverlay(asset.url, bounds, { pane: 'artwork', alt: '', interactive: false })
    artwork?.on('load', () => {
      const image = artwork.getElement()
      if (image.naturalWidth === asset.width && image.naturalHeight === asset.height) setArtworkReady(true)
      else onArtworkError()
    }).on('error', onArtworkError).addTo(map)
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false, debounceMoveend: true }))
    observer.observe(element.current)
    return () => {
      observer.disconnect()
      artwork?.off()
      instance.current = null
      map.remove()
    }
  }, [asset, bounds, panBounds, legacy, onArtworkError])

  useEffect(() => {
    const map = instance.current.map
    const touch = window.matchMedia('(pointer: coarse), (max-width: 760px)')
    function gestures() {
      const enable = !touch.matches || exploring
      for (const handler of [map.dragging, map.touchZoom, map.doubleClickZoom, map.scrollWheelZoom]) {
        if (enable) handler.enable()
        else handler.disable()
      }
    }
    gestures()
    touch.addEventListener('change', gestures)
    return () => touch.removeEventListener('change', gestures)
  }, [exploring, asset])

  useEffect(() => {
    const { map, layers } = instance.current
    const focusedKey = document.activeElement?.dataset.mapFacility
    const layer = layers.base.clearLayers()
    const endpoints = layers.endpoints.clearLayers()
    if (legacy || inspectGraph) {
      const nodes = new Map(graph.nodes.filter((item) => item.access_zone !== 'restricted').map((item) => [item.id, item]))
      drawConnections(layer, nodes, graph.edges, coordinates)
      for (const node of nodes.values()) {
        L.circleMarker(toMapPoint(node), { pane: 'graph', radius: 2.5, weight: 0, fillColor: '#475569',
          opacity: 0.65, fillOpacity: 0.65, interactive: false }).addTo(layer)
      }
    }
    const labels = []
    const instruction = route?.instructions[step]
    const stepNodes = new Set(route?.nodes.slice(instruction?.node_index, (instruction?.node_index ?? 0) + 1)
      .map((node) => node.id))
    for (const segment of segments) {
      if (segment.index >= instruction?.edge_start_index && segment.index <= instruction?.edge_end_index) {
        for (const node of segment.points) stepNodes.add(node.id)
      }
    }
    const shared = start?.node.id === destination?.node.id
    for (const [choice, short, variant, label] of [
      [start, shared ? 'S/D' : 'S', 'start', shared ? 'Start and destination' : 'Start'],
      [shared ? null : destination, 'D', 'end', 'Destination'],
    ]) {
      if (choice?.node.floor_id !== floor.id) continue
      const item = marker(toMapPoint(choice.node), short, variant, {
        pane: 'endpoints', keyboard: false, interactive: false,
      }).addTo(endpoints)
      labels.push({ item, key: variant, text: `${label} · ${choice.label}`, priority: 5 })
    }
    for (const option of options) {
      if (!option.category && option.key !== selectedKey) continue
      const appearance = facilityIcon(option.categoryId)
      if (filter && appearance.group !== filter && option.key !== selectedKey) continue
      const chosen = option.key === selectedKey
      const item = marker(toMapPoint(option.node), createFacilityPictogram(appearance.path), `facility tone-${appearance.tone}`, {
        title: option.label, alt: option.label, zIndexOffset: option.key === selectedKey ? 100 : 0,
      }).on('click', () => setSelected(option.key)).addTo(layer)
      const icon = item.getElement()
      icon.dataset.mapFacility = option.key
      icon.setAttribute('aria-label', [option.label, option.category,
        option.node.access_zone === 'screened' && 'Screened area'].filter(Boolean).join(' · '))
      icon.setAttribute('aria-pressed', String(chosen))
      icon.classList.toggle('selected-marker', chosen)
      icon.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          setSelected(option.key)
        }
      })
      icon.addEventListener('focus', () => item.openTooltip())
      icon.addEventListener('blur', () => {
        if (!item.getTooltip()?.options.permanent) item.closeTooltip()
      })
      const atEndpoint = labels.some(({ priority, item: endpoint }) => priority === 5 &&
        endpoint.getLatLng().equals(item.getLatLng()))
      labels.push({ item, key: option.key, text: option.label, chosen, important: appearance.prominent, atEndpoint,
        alongStep: stepNodes.has(option.node.id), priority: 0 })
    }

    function updateLabels() {
      const mapRect = element.current.getBoundingClientRect()
      const controls = controlsElement.current?.querySelector('.map-controls')
      const buttons = Array.from(controls?.children ?? [])
      const controlBounds = buttons.length ? {
        left: 0, top: 0, right: mapRect.width,
        bottom: Math.max(...buttons.map((button) => button.getBoundingClientRect().bottom)) - mapRect.top,
      } : { left: 0, top: 0, right: mapRect.width, bottom: 54 }
      const placements = placeMapLabels(labels.map(({ item, key, text, priority, chosen, important, alongStep, atEndpoint }) => ({
        key, ...map.latLngToContainerPoint(item.getLatLng()), width: Math.min(170, text.length * 8 + 18),
        priority: atEndpoint ? 0 : priority || (alongStep ? 4 : chosen ? 3 : important ? 2 : map.getZoom() >= 0.5 ? 1 : 0),
      })), map.getSize(), controlBounds)
      const offsets = { left: [-18, 0], right: [18, 0], top: [0, -18], bottom: [0, 18] }
      for (const { item, key, text, priority } of labels) {
        const direction = placements.get(key)
        item.unbindTooltip()
        if (priority && !direction) continue
        const label = textLabel(text)
        label.setAttribute('aria-hidden', 'true')
        item.bindTooltip(label, { permanent: Boolean(direction), direction: direction ?? 'auto',
          offset: direction ? offsets[direction] : [0, -16], className: 'facility-label' })
        if (item.getElement() === document.activeElement) item.openTooltip()
      }
    }
    updateLabels()
    labels.find(({ key }) => key === focusedKey)?.item.getElement()?.focus({ preventScroll: true })
    map.on('moveend resize', updateLabels)
    return () => map.off('moveend resize', updateLabels)
  }, [graph, options, filter, selectedKey, legacy, inspectGraph, coordinates, toMapPoint, asset,
    start, destination, floor.id, route, step, segments, artworkReady, exploring])

  useEffect(() => {
    const { map, layers } = instance.current
    function updateRoute() {
      layers.route.clearLayers()
      for (const segment of segments) drawRouteSegment(layers.route, segment, false, toMapPoint, map.getZoom())
    }
    updateRoute()
    map.on('zoomend', updateRoute)
    return () => map.off('zoomend', updateRoute)
  }, [segments, toMapPoint, asset])

  useEffect(() => {
    const { map, layers } = instance.current
    const layer = layers.instruction.clearLayers()
    const instruction = route?.instructions[step]
    if (instruction?.edge_start_index == null || instruction.edge_end_index == null) return
    const activeSegments = segments.filter(({ index }) => index >= instruction.edge_start_index && index <= instruction.edge_end_index)
    function updateStep() {
      layer.clearLayers()
      for (const segment of activeSegments) drawRouteSegment(layer, segment, true, toMapPoint, map.getZoom())
      drawStepDirection(layer, activeSegments, toMapPoint, map.getZoom())
    }
    updateStep()
    map.on('zoomend', updateStep)
    return () => map.off('zoomend', updateStep)
  }, [route, step, segments, toMapPoint, asset])

  return <section className="panel indoor-map" aria-labelledby="map-title">
    <div className="map-heading">
      <div><h2 id="map-title">Indoor map</h2><span className="muted">{legacy ? 'Legacy demonstration schematic' : asset.label}</span></div>
      <label>Facilities
        <select aria-label="Map facility filter" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="">All facilities</option>
          {facilityGroups.map((group) => <option key={group}>{group}</option>)}
        </select>
      </label>
    </div>
    <div className="map-stage">
      {/* Keep className stable so React preserves the classes Leaflet adds to this element. */}
      <div ref={element} className="map-canvas" data-exploring={exploring} data-map-ready={artworkReady} aria-hidden={!artworkReady}
        tabIndex={artworkReady ? 0 : -1} role="region"
        aria-label="Interactive floor map. Use arrow keys to pan and plus or minus to zoom." />
      {!artworkReady && <p className="map-loading" role="status">Loading floor artwork…</p>}
      {artworkReady && <div ref={controlsElement}><MapControls onZoom={(delta) => instance.current?.map.setZoom(instance.current.map.getZoom() + delta)}
        onFit={fit} onReset={() => { setSelected(null); instance.current?.map.stop(); fit() }}
        exploring={exploring} onExplore={() => setExploring((value) => !value)} /></div>}
    </div>
    <MapLegend />
    <p className="map-disclaimer">{asset.disclaimer || demonstrationDisclaimer}</p>
    {selected ? <div className="facility-detail">
      <div><h3>{selected.label}</h3>
        <p className="muted">{[selected.category || 'Map point',
          selected.node.access_zone === 'screened' && 'Screened area', selected.verification].filter(Boolean).join(' · ')}</p>
        {selected.description && <p>{selected.description}</p>}
      </div>
      <div className="planner-tools">
        <button type="button" onClick={() => onStart(selected)}>Set as start</button>
        <button type="button" onClick={() => onDestination(selected)}>Set as destination</button>
        <button type="button" aria-label="Close location details" onClick={() => setSelected(null)}>×</button>
      </div>
    </div> : !graph.facilities.length && <p className="muted facility-detail">No facilities on this floor. Map points remain available in the route planner.</p>}
  </section>
}
