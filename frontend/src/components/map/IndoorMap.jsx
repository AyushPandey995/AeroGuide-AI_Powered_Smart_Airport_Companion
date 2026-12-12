import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import MapControls from './MapControls.jsx'
import MapLegend from './MapLegend.jsx'
import { facilityGroups, facilityPresentation, floorBounds, floorRouteSegments, prominentCategory, toMapPoint } from './schematic.js'

const fitOptions = { padding: [24, 24], animate: false }

function marker(node, symbol, variant, options = {}) {
  const badge = document.createElement('span')
  badge.className = `marker-badge ${variant}`
  badge.textContent = symbol
  return L.marker(toMapPoint(node), {
    ...options,
    icon: L.divIcon({ className: 'map-marker', html: badge, iconSize: [28, 28], iconAnchor: [14, 14] }),
  })
}

function textLabel(text) {
  const label = document.createElement('span')
  label.textContent = text
  return label
}

function drawConnections(layer, nodes, edges) {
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
      const angle = Math.atan2((end.y - start.y) * 600, (end.x - start.x) * 1000)
      arrow.style.transform = `rotate(${angle}rad)`
      L.marker(toMapPoint({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }), {
        pane: 'graph', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'direction-arrow', html: arrow, iconSize: [14, 14] }),
      }).addTo(layer)
    }
  }
}

function drawRouteSegment(layer, segment, active) {
  const { edge, index, points } = segment
  const color = active ? '#6D28D9' : '#1D4ED8'
  const pane = active ? 'instruction' : 'route'
  let feature
  if (points.length === 2) {
    const coordinates = points.map(toMapPoint)
    L.polyline(coordinates, { pane, interactive: false, color: '#FFFFFF', weight: active ? 11 : 8 }).addTo(layer)
    feature = L.polyline(coordinates, { pane, interactive: false, color, weight: active ? 7 : 4 })
  } else {
    feature = L.circleMarker(toMapPoint(points[0]), { pane, radius: active ? 14 : 11,
      fill: false, color, weight: 4, dashArray: '4 3' })
    feature.bindTooltip(textLabel(`Floor connection · ${edge.kind}`))
  }
  feature.addTo(layer).getElement()?.setAttribute(active ? 'data-step-edge' : 'data-route-edge', index)
}

export default function IndoorMap({ graph, options, floor, route, step, start, destination, onStart, onDestination }) {
  const element = useRef(null)
  const instance = useRef(null)
  const [selectedKey, setSelected] = useState(null)
  const [filter, setFilter] = useState('')
  const [exploring, setExploring] = useState(false)
  const selected = options.find((item) => item.key === selectedKey)
  const segments = useMemo(() => floorRouteSegments(route, floor.id), [route, floor.id])
  const fit = () => instance.current?.map.fitBounds(floorBounds, fitOptions)

  useEffect(() => {
    const map = L.map(element.current, {
      crs: L.CRS.Simple, renderer: L.svg(), minZoom: -4, maxZoom: 2, zoomSnap: 0.25,
      maxBounds: [[-240, -400], [840, 1400]], zoomControl: false, attributionControl: false,
      zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false,
    })
    for (const [name, order] of [['graph', 350], ['route', 410], ['instruction', 420], ['endpoints', 625]]) {
      map.createPane(name).style.zIndex = order
    }
    const layers = Object.fromEntries(['base', 'route', 'instruction', 'endpoints']
      .map((key) => [key, L.layerGroup().addTo(map)]))
    instance.current = { map, layers }
    map.fitBounds(floorBounds, fitOptions)
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false, debounceMoveend: true }))
    observer.observe(element.current)
    return () => {
      observer.disconnect()
      instance.current = null
      map.remove()
    }
  }, [])

  useEffect(() => {
    instance.current?.map.fitBounds(floorBounds, fitOptions)
  }, [floor.id])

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
  }, [exploring])

  useEffect(() => {
    const { map, layers } = instance.current
    const layer = layers.base.clearLayers()
    const nodes = new Map(graph.nodes.filter((item) => item.access_zone !== 'restricted').map((item) => [item.id, item]))
    drawConnections(layer, nodes, graph.edges)
    for (const node of nodes.values()) {
      L.circleMarker(toMapPoint(node), { pane: 'graph', radius: 2.5, weight: 0, fillColor: '#475569',
        opacity: 0.65, fillOpacity: 0.65, interactive: false }).addTo(layer)
    }
    const labels = []
    for (const option of options) {
      if (!option.category && option.key !== selectedKey) continue
      const appearance = facilityPresentation(option.categoryId)
      if (filter && appearance.group !== filter && option.key !== selectedKey) continue
      const checkpoint = option.categoryId === 'security-checkpoint'
      const item = marker(option.node, appearance.symbol, checkpoint ? 'checkpoint' : 'facility', {
        title: option.label, alt: option.label, zIndexOffset: option.key === selectedKey ? 100 : 0,
      }).on('click', () => setSelected(option.key)).addTo(layer)
      const label = textLabel(option.label)
      const important = prominentCategory(option.categoryId)
      const chosen = option.key === selectedKey
      labels.push({ item, label, important, chosen })
      if (chosen) item.getElement()?.classList.add('selected-marker')
    }

    function updateLabels() {
      const occupied = []
      for (const { item, label, important, chosen } of labels
        .sort((a, b) => Number(b.chosen) - Number(a.chosen) || Number(b.important) - Number(a.important))) {
        const point = map.latLngToContainerPoint(item.getLatLng())
        const width = Math.min(175, label.textContent.length * 7 + 18)
        const box = [point.x + 15, point.y - 12, point.x + 15 + width, point.y + 12]
        const room = occupied.every(([left, top, right, bottom]) =>
          box[2] < left || box[0] > right || box[3] < top || box[1] > bottom)
        const permanent = chosen || ((important || map.getZoom() >= 0.5) && room)
        item.unbindTooltip().bindTooltip(label, { permanent, direction: 'right', offset: [15, 0], className: 'facility-label' })
        if (permanent) occupied.push(box)
      }
    }
    updateLabels()
    map.on('zoomend resize', updateLabels)
    return () => map.off('zoomend resize', updateLabels)
  }, [graph, options, filter, selectedKey])

  useEffect(() => {
    const layer = instance.current.layers.route.clearLayers()
    for (const segment of segments) drawRouteSegment(layer, segment, false)
  }, [segments])

  useEffect(() => {
    const layer = instance.current.layers.instruction.clearLayers()
    const instruction = route?.instructions[step]
    if (instruction?.edge_start_index == null || instruction.edge_end_index == null) return
    for (const segment of segments) {
      if (segment.index >= instruction.edge_start_index && segment.index <= instruction.edge_end_index) {
        drawRouteSegment(layer, segment, true)
      }
    }
  }, [route, step, segments])

  useEffect(() => {
    const layer = instance.current.layers.endpoints.clearLayers()
    const shared = start?.node.id === destination?.node.id
    if (start?.node.floor_id === floor.id) {
      marker(start.node, shared ? 'S/D' : 'S', 'start', { pane: 'endpoints', keyboard: false, interactive: false })
        .addTo(layer).bindTooltip(textLabel(shared ? 'Start and destination' : 'Start'))
    }
    if (!shared && destination?.node.floor_id === floor.id) {
      marker(destination.node, 'D', 'end', { pane: 'endpoints', keyboard: false, interactive: false })
        .addTo(layer).bindTooltip(textLabel('Destination'))
    }
  }, [start, destination, floor.id])

  return <section className="panel indoor-map" aria-labelledby="map-title">
    <div className="map-heading">
      <div><h2 id="map-title">Indoor map</h2><span className="muted">Level {floor.level} · Schematic</span></div>
      <label>Facilities
        <select aria-label="Map facility filter" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="">All facilities</option>
          {facilityGroups.map((group) => <option key={group}>{group}</option>)}
        </select>
      </label>
    </div>
    <div className="map-stage">
      {/* Keep className stable so React preserves the classes Leaflet adds to this element. */}
      <div ref={element} className="map-canvas" data-exploring={exploring} tabIndex={0} role="region"
        aria-label="Interactive floor schematic. Use arrow keys to pan and plus or minus to zoom." />
      <MapControls onZoom={(delta) => instance.current?.map.setZoom(instance.current.map.getZoom() + delta)}
        onFit={fit} onReset={() => { setSelected(null); instance.current?.map.stop(); fit() }}
        exploring={exploring} onExplore={() => setExploring((value) => !value)} />
    </div>
    <MapLegend />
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
