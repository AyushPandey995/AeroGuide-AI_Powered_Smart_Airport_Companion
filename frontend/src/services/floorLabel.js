export function floorLabel(level, label) {
  // Bundles for unnumbered academic areas use the area name as their display label.
  if (label?.endsWith(' demonstration area')) return label
  return level == null ? '' : `Level ${level}`
}
