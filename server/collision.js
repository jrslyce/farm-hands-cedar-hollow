import { BUILDINGS, FARM_FENCE, GRANARY, MODELS } from '../shared.js'

function box(x, z, halfWidth, halfDepth, sin = 0, cos = 1) {
  return {
    x,
    z,
    halfWidth,
    halfDepth,
    sin,
    cos,
    extentX: halfWidth * Math.abs(cos) + halfDepth * Math.abs(sin),
    extentZ: halfWidth * Math.abs(sin) + halfDepth * Math.abs(cos),
  }
}

const { shed, showroom, supply } = BUILDINGS
const rear = shed.z - shed.depth / 2
const walls = [
  box(shed.x, rear + 0.04, shed.width / 2 + 0.15, 0.2),
  ...[-1, 1].map((side) => box(shed.x + (side * shed.width) / 2, shed.z, 0.15, shed.depth / 2 + 0.15)),
  ...[showroom, supply].map(({ x, z, width, depth }) => box(x, z + 0.12, width / 2 + 0.15, depth / 2 + 0.28)),
  ...[-1, 1].map((side) => box(supply.x + side * 5, supply.z + supply.depth / 2 + 0.9, 1.13, 0.72)),
  box(GRANARY.tower.x, GRANARY.tower.z, GRANARY.tower.width / 2, GRANARY.tower.depth / 2),
]

// Each part is [centre along the rig, half width, half length] in model metres.
// Use separate rectangles for wide implements and the narrower tractor ahead.
const trailers = {
  wagon: [6.25, 1.35, 4.31],
  semi: [6.65, 1.35, 4.31],
}

function footprint(v, clearance = 0, forward = 0) {
  const { kind, size } = MODELS[v.model]
  const sin = Math.sin(v.yaw),
    cos = Math.cos(v.yaw)
  // Straight travel sweeps each part into a longer box on the same axis.
  const halfTravel = forward / 2
  const part = ([offset, halfWidth, halfLength]) =>
    box(
      v.x + (offset - halfTravel) * sin,
      v.z + (offset - halfTravel) * cos,
      halfWidth + clearance,
      halfLength + clearance + halfTravel,
      sin,
      cos,
    )

  if (kind === 'semi') return [part([-2, 1.64, 4.15]), part(trailers.semi)]
  if (kind === 'combine') return [part([2.1, 1.82, 3.62]), part([-3.9, 3.03, 1.62])]
  if (size) return [part([0, size[0] / 2, size[1] / 2])]
  if (kind === 'drone') return [part([0, 1.25, 1.25])]
  if (kind === 'mower') return [part([0, 0.9, 1.3])]
  const cab = part(v.model === 'atlas' ? [-0.33, 1.23, 2.41] : [-0.1, 1.23, 2.18])
  const parts = [cab]
  if (v.model === 'ridge') parts.push(part([0.95, 1.87, 0.82]))
  if (kind === 'wagon') parts.push(part(trailers.wagon))
  if (kind === 'tractor' && v.tool !== 'none') parts.push(part([3.8, 2.08, 1.12]))
  return parts
}

// Positive depth means the two boxes penetrate on every separating axis.
function boxDepth(a, b) {
  const x = b.x - a.x,
    z = b.z - a.z
  if (Math.abs(x) >= a.extentX + b.extentX || Math.abs(z) >= a.extentZ + b.extentZ) return 0
  const cos = Math.abs(a.cos * b.cos + a.sin * b.sin)
  const sin = Math.abs(a.sin * b.cos - a.cos * b.sin)
  return Math.min(
    a.halfWidth + b.halfWidth * cos + b.halfDepth * sin - Math.abs(x * a.cos - z * a.sin),
    a.halfDepth + b.halfWidth * sin + b.halfDepth * cos - Math.abs(x * a.sin + z * a.cos),
    b.halfWidth + a.halfWidth * cos + a.halfDepth * sin - Math.abs(x * b.cos - z * b.sin),
    b.halfDepth + a.halfWidth * sin + a.halfDepth * cos - Math.abs(x * b.sin + z * b.cos),
  )
}

function binDepth(part, { x, z, radius }) {
  const dx = x - part.x,
    dz = z - part.z
  const u = Math.abs(dx * part.cos - dz * part.sin) - part.halfWidth
  const v = Math.abs(dx * part.sin + dz * part.cos) - part.halfDepth
  return radius - Math.hypot(Math.max(0, u), Math.max(0, v)) - Math.min(0, Math.max(u, v))
}

const fenceDepthX = (part) => Math.abs(part.x) + part.extentX - (FARM_FENCE - 0.09)
const fenceDepthZ = (part) => Math.abs(part.z) + part.extentZ - (FARM_FENCE - 0.09)

export function collides(next, fleet, exclude, { previous, clearance = 0, forward = 0 } = {}) {
  const parts = footprint(next, clearance, forward)
  const previousParts = previous && footprint(previous)
  // Older saves and tool changes can start in a wall. Permit escape or
  // movement along its face while rejecting deeper or new intersections.
  function deepens(depth, obstacle) {
    return parts.some((part, i) => {
      const after = depth(part, obstacle)
      return after > 1e-6 && (!previousParts || after > Math.max(0, depth(previousParts[i], obstacle)) + 1e-6)
    })
  }
  if (
    deepens(fenceDepthX) ||
    deepens(fenceDepthZ) ||
    walls.some((wall) => deepens(boxDepth, wall)) ||
    GRANARY.bins.some((bin) => deepens(binDepth, bin))
  )
    return true

  const reach = 23 + forward
  for (const other of fleet.values()) {
    if (other === exclude || Math.abs(other.x - next.x) > reach || Math.abs(other.z - next.z) > reach) continue
    if (footprint(other).some((part) => deepens(boxDepth, part))) return true
  }
  return false
}
