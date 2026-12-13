import { bomMapKey, demonstrationDisclaimer } from './mapAssets.js'

export const mapManifest = {
  [bomMapKey]: {
    airportId: 'bom',
    terminalId: 'bom-t2',
    floorId: 'bom-t2-l4',
    label: 'Mumbai Terminal 2 · Level 4 demonstration',
    assetRef: 'bom-passenger-artwork',
    width: 1000,
    height: 600,
    format: 'svg',
    version: '1.1.0',
    graphRevision: 'ce755b1fcccc95b6',
    verificationStatus: 'illustrative',
    source: { type: 'original', description: 'Drawn for AeroGuide around the bundled demonstration graph.' },
    reusePermission: 'project-original',
    attribution: 'AeroGuide academic project',
    disclaimer: demonstrationDisclaimer,
  },
}
