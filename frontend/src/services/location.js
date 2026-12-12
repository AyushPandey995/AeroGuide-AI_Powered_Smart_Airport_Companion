export const manualLocation = 'Choose a starting location manually.'

// A verified positioning adapter must supply both calibration and a node resolver.
// The guest demo supplies neither. It never asks the browser for a position.
export async function suggestStartingNode({
  calibration,
  positioning,
  geolocation = globalThis.navigator?.geolocation,
  secure = globalThis.isSecureContext,
} = {}) {
  if (!calibration || !positioning?.resolvePosition) {
    return { message: `Indoor positioning is unavailable for this floor. ${manualLocation}` }
  }
  if (!secure || !geolocation) {
    return { message: `Device location is unavailable in this browser context. ${manualLocation}` }
  }
  try {
    const position = await new Promise((resolve, reject) =>
      geolocation.getCurrentPosition(resolve, reject, { timeout: 8000, enableHighAccuracy: true }))
    const outcome = await positioning.resolvePosition(position.coords, calibration)
    if (outcome.node) return { node: outcome.node, message: 'Confirm the suggested starting point.' }
    const reason = outcome.reason === 'outside'
      ? 'The device is outside the supported airport area.'
      : 'Device accuracy is insufficient to suggest an indoor starting point.'
    return { message: `${reason} ${manualLocation}` }
  } catch (error) {
    const reason = error.code === 1 ? 'Location permission was denied.'
      : error.code === 3 ? 'Device positioning timed out.' : 'The device position is unavailable.'
    return { message: `${reason} ${manualLocation}` }
  }
}
