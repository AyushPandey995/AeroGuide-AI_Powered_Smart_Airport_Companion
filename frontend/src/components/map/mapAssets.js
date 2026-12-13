export const demonstrationDisclaimer =
  'Academic demonstration map — illustrative layout, not to scale. Not intended for real-world airport navigation.'

export const bomMapKey = 'bom-t2-l4-passenger-map'
const owns = (item, scope) => item.airportId === scope.airportId &&
  item.terminalId === scope.terminalId && item.floorId === scope.floorId
const legacyBom = { airportId: 'bom', terminalId: 'bom-t2', floorId: 'bom-t2-l4' }

function byId(a, b) {
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
}

// Fingerprint the public floor topology. Costs and labels can change without moving the artwork.
export function graphRevision({ nodes, edges }) {
  const data = JSON.stringify([
    nodes.map((n) => [n.id, n.x, n.y, n.access_zone]).sort(byId),
    edges.map((e) => [e.id, e.from_node_id, e.to_node_id, e.kind,
      e.from_floor_id, e.to_floor_id]).sort(byId),
  ])
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(data)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n)
  }
  return hash.toString(16).padStart(16, '0')
}

const svgElements = new Set(['svg', 'title', 'desc', 'g', 'path', 'rect', 'polyline', 'polygon',
  'circle', 'line', 'ellipse', 'text', 'tspan'])
const svgAttributes = new Set(['xmlns', 'width', 'height', 'viewBox', 'id', 'role', 'aria-labelledby',
  'd', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'rx', 'ry', 'cx', 'cy', 'r', 'points', 'fill', 'stroke',
  'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'font-family', 'font-size',
  'font-weight', 'letter-spacing', 'text-anchor', 'opacity', 'transform'])

// Accept only the static drawing subset used by local artwork. No URLs, entities, CSS or active elements.
export function isStaticSvg(source, width, height) {
  if (typeof source !== 'string') return false
  const tokens = source.match(/<[^<>]*>|[^<>]+/g) ?? []
  if (tokens.join('') !== source) return false
  const stack = []
  let rootSeen = false
  for (const token of tokens) {
    if (!token.startsWith('<')) {
      if (token.trim() && (!['text', 'tspan', 'title', 'desc'].includes(stack.at(-1)) || token.includes('&'))) return false
      continue
    }
    const closing = token.match(/^<\/(\w+)>$/)
    if (closing) {
      if (stack.pop() !== closing[1]) return false
      continue
    }
    const opening = token.match(/^<(\w+)([^<>]*?)(\/?)>$/)
    if (!opening || !svgElements.has(opening[1])) return false
    const [, tag, attributes, selfClosing] = opening
    const values = new Map()
    let rest = attributes
    while (rest.trim()) {
      const match = rest.match(/^\s+([\w-]+)="([^"&<>]*)"/)
      if (!match || !svgAttributes.has(match[1]) || values.has(match[1])) return false
      const [, name, value] = match
      if (name === 'xmlns' ? tag !== 'svg' || value !== 'http://www.w3.org/2000/svg'
        : /\burl\s*\(|[:\\]/i.test(value)) return false
      values.set(name, value)
      rest = rest.slice(match[0].length)
    }
    if (tag === 'svg') {
      if (rootSeen || values.get('xmlns') !== 'http://www.w3.org/2000/svg' ||
        values.get('width') !== String(width) || values.get('height') !== String(height) ||
        values.get('viewBox') !== `0 0 ${width} ${height}`) return false
      rootSeen = true
    } else if (!stack.length) return false
    if (!selfClosing) stack.push(tag)
  }
  return rootSeen && stack.length === 0
}

export function resolveMapAsset({ scope, floor, graph, manifest, assets }) {
  if (!owns({ airportId: floor.airport_id, terminalId: floor.terminal_id, floorId: floor.id }, scope)) return null
  const key = floor.map_asset_key || (owns(legacyBom, scope) ? bomMapKey : '')
  const entry = Object.hasOwn(manifest, key) ? manifest[key] : null
  if (!entry || !owns(entry, scope) || !Number.isSafeInteger(entry.width) || !Number.isSafeInteger(entry.height) ||
    entry.width <= 0 || entry.height <= 0 || !['svg', 'png', 'jpeg', 'webp'].includes(entry.format) ||
    entry.graphRevision !== graphRevision(graph) ||
    graph.nodes.some((node) => node.airport_id !== scope.airportId || node.floor_id !== scope.floorId) ||
    graph.edges.some((edge) => edge.airport_id !== scope.airportId)) return null
  const asset = Object.hasOwn(assets, entry.assetRef) ? assets[entry.assetRef] : null
  if (!asset || asset.format !== entry.format || !asset.url ||
    (entry.format === 'svg' && !isStaticSvg(asset.source, entry.width, entry.height))) return null
  return { ...entry, url: asset.url, allowLegacyFallback: key === bomMapKey }
}
