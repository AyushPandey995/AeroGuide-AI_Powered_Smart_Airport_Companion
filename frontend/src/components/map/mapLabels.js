const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

// Keep labels inside the map, away from other labels and visible marker centers.
export function placeMapLabels(items, viewport, controls) {
  const placements = new Map()
  const occupied = controls ? [controls] : []
  for (const item of [...items].sort((a, b) => b.priority - a.priority)) {
    if (item.priority === 0) continue
    const { x, y, key, width } = item
    const height = 24
    const gap = 18
    const candidates = [
      ['right', x + gap, y - height / 2], ['left', x - gap - width, y - height / 2],
      ['bottom', x - width / 2, y + gap], ['top', x - width / 2, y - gap - height],
    ]
    for (const [direction, left, top] of candidates) {
      const box = { left, top, right: left + width, bottom: top + height }
      if (left < 4 || top < 4 || box.right > viewport.x - 4 || box.bottom > viewport.y - 4) continue
      if (occupied.some((other) => intersects(box, other))) continue
      if (items.some((other) => other.key !== key && intersects(box, {
        left: other.x - 11, top: other.y - 11, right: other.x + 11, bottom: other.y + 11,
      }))) continue
      occupied.push(box)
      placements.set(key, direction)
      break
    }
  }
  return placements
}
