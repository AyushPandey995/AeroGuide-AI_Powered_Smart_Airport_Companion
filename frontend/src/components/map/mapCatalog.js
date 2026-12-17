import bomUrl from './assets/bom-t2-l4.svg?no-inline'
import bomSource from './assets/bom-t2-l4.svg?raw'
import delUrl from './assets/del-t3-departures.svg?no-inline'
import delSource from './assets/del-t3-departures.svg?raw'
import { demonstrationDisclaimer, resolveMapAsset } from './mapAssets.js'
import { mapManifest } from './mapManifest.js'

const manifest = { ...mapManifest }
const assets = {
  'bom-passenger-artwork': { url: bomUrl, source: bomSource, format: 'svg' },
  'del-departures-artwork': { url: delUrl, source: delSource, format: 'svg' },
}

// The disposable Chrome suite also exercises two fictional floors. The production build omits them.
const fixtureKeys = new Set()
if (import.meta.env.DEV && import.meta.env.VITE_AEROGUIDE_MAP_FIXTURES === '1') {
  for (const [floorId, width, height, graphRevision] of [
    ['test-fictional-ground', 1200, 750, '3a0a597eb6edaf13'],
    ['test-fictional-upper', 750, 1000, '7368182d3d29f022'],
  ]) {
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect x="0" y="0" width="${width}" height="${height}" fill="#edf4fa"/></svg>`
    fixtureKeys.add(floorId)
    manifest[floorId] = {
      airportId: 'test-fictional', terminalId: 'test-fictional-t2', floorId,
      label: 'Fictional test floor', assetRef: floorId, width, height, format: 'svg', version: 'test',
      graphRevision, verificationStatus: 'illustrative', disclaimer: demonstrationDisclaimer,
    }
    assets[floorId] = { url: `data:image/svg+xml,${encodeURIComponent(source)}`, source, format: 'svg' }
  }
}

export function getFloorMap(scope, floor, graph) {
  const lookup = !floor.map_asset_key && fixtureKeys.has(floor.id) ? { ...floor, map_asset_key: floor.id } : floor
  return resolveMapAsset({ scope, floor: lookup, graph, manifest, assets })
}
