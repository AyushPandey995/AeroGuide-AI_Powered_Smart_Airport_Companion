// SVG y increases downward. CRS.Simple latitude increases upward.
export function createMapCoordinates(width, height) {
  return {
    bounds: [[0, 0], [height, width]],
    panBounds: [[-height * 0.4, -width * 0.4], [height * 1.4, width * 1.4]],
    toSvgPoint: ({ x, y }) => [width * x, height * y],
    toMapPoint: ({ x, y }) => [height * (1 - y), width * x],
  }
}
