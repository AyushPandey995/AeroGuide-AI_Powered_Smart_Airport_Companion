// Scale casing to the artwork so tight passages never get a wider stroke as the floor zooms out.
export const routeCasingWidth = 12

export function mapRouteStyle(zoom, active) {
  const scale = 2 ** zoom
  return {
    color: active ? '#6D28D9' : '#1D4ED8',
    casing: Math.min(routeCasingWidth * scale, active ? 13 : 11),
    weight: Math.min((active ? 9 : 7.5) * scale, active ? 10 : 8),
  }
}
