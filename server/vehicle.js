import { schema, t } from '@colyseus/schema'
import { HALF, MODELS, TICK_RATE } from '../shared.js'

export const Vehicle = schema(
  {
    id: t.string(),
    model: t.string(),
    owner: t.uint8(),
    tool: t.string(),
    driver: t.string().default(''),
    seat: t.uint8().default(0),
    x: t.float32(),
    z: t.float32(),
    yaw: t.float32().default(0),
    speed: t.float32().default(0),
    steer: t.float32().default(0),
    grain: t.uint16().default(0),
    dump: t.float32().default(0),
    trial: t.boolean().default(false),
    transfer: t.boolean().default(false),
    transferTarget: t.string().default(''),
    down: t.boolean().default(false),
  },
  'Vehicle',
)

export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

export function machine(id, model, owner, x, z, tool = 'none') {
  return new Vehicle({ id, model, owner, x, z, tool: model === 'combine' ? 'header' : tool })
}

export function parkSpot(vehicles, model, exclude) {
  for (let i = 0; i < 8; i++) {
    const spot = { x: -73.5 + 5 * i, z: model === 'semi' || model === 'wagon' ? -49 : -52, yaw: Math.PI }
    const candidate = { ...spot, model }
    if (![...vehicles.values()].some((v) => v !== exclude && overlaps(candidate, v))) return spot
  }
}

// Multiple overlapping discs provide a cheap footprint along each rig.
// The last truck disc includes the trailer, even if its cab is already clear.
const chassis = {
  tractor: [-1, 1.1],
  attached: [-1, 1.1, 3.7],
  wagon: [-1, 1.5, 4, 6.5, 9],
  semi: [-4.6, -2.2, 0, 2.4, 4.8, 7.2, 9.3],
  combine: [-4, -1.3, 1.4, 4.2],
}

function shape(v) {
  const kind = MODELS[v.model].kind
  return kind === 'tractor' && v.tool !== 'none' ? chassis.attached : chassis[kind]
}

function overlaps(a, b) {
  if (Math.abs(a.x - b.x) > 22 || Math.abs(a.z - b.z) > 22) return false
  const ax = Math.sin(a.yaw),
    az = Math.cos(a.yaw),
    bx = Math.sin(b.yaw),
    bz = Math.cos(b.yaw)
  for (const i of shape(a)) {
    for (const j of shape(b)) {
      const dx = a.x + ax * i - b.x - bx * j
      const dz = a.z + az * i - b.z - bz * j
      if (dx * dx + dz * dz < 3.2 ** 2) return true
    }
  }
  return false
}

// A flat farm uses a kinematic bicycle with a speed-dependent steering limit.
// Distances per step are at most 47 cm, much smaller than our collision proxies.
function blocked(x, z) {
  return (
    Math.abs(x) > HALF - 2 ||
    Math.abs(z) > HALF - 2 ||
    (Math.abs(x - 52) < 12.8 && Math.abs(z + 56) < 8.8) ||
    (Math.abs(x - 79) < 10.8 && Math.abs(z + 56) < 8.8) ||
    (Math.abs(x - 75) < 8 && Math.abs(z) < 15) ||
    (Math.abs(x + 56) < 21.5 && Math.abs(z + 61) < 1.7) ||
    (Math.abs(Math.abs(x + 56) - 20) < 1.6 && Math.abs(z + 52) < 10)
  )
}

function approach(from, to, step) {
  return from + Math.max(-step, Math.min(step, to - from))
}

export function drive(vehicle, input, fleet) {
  const v = vehicle,
    model = MODELS[v.model]
  const load = v.grain / (model.capacity || 1)
  const throttle = input.throttle
  // A matched work speed lets the drill follow the cultivator without catching it.
  const speedLimit = v.down ? 4 : model.speed
  const target = throttle * (throttle < 0 ? Math.min(4, speedLimit) : speedLimit) * (1 - 0.25 * load)
  const braking = v.speed * target < 0
  const acceleration = braking
    ? 6.4
    : !throttle
      ? 3.4
      : (2.65 * model.power) / (1 + load * 0.65 + (v.down ? 0.45 : 0))
  v.speed = approach(v.speed, target, acceleration / TICK_RATE)
  v.steer = approach(v.steer, input.steer, (input.steer ? 2.5 : 4) / TICK_RATE)
  if (!v.speed) return false

  const wheelbase = model.kind === 'semi' ? 4.8 : model.kind === 'combine' ? 3.7 : 2.85
  const angle = (v.steer * 0.61) / (1 + 0.005 * v.speed ** 2)
  const travel = v.speed / TICK_RATE
  const yaw = v.yaw - (travel * Math.tan(angle)) / wheelbase
  const x = v.x - travel * Math.sin(yaw),
    z = v.z - travel * Math.cos(yaw)
  const next = { model: v.model, tool: v.tool, x, z, yaw }
  if (shape(v).some((d) => blocked(x + d * Math.sin(yaw), z + d * Math.cos(yaw)))) {
    v.speed = 0
    return false
  }
  for (const other of fleet.values()) {
    if (other === v) continue
    if (overlaps(next, other) && distance(other, next) <= distance(other, v)) {
      v.speed = 0
      return false
    }
  }
  v.x = x
  v.z = z
  v.yaw = yaw
  return true
}
