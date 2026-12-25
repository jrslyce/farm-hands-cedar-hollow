import { schema, t } from '@colyseus/schema'
import { BUILDINGS, MODELS, TICK_RATE } from '../shared.js'
import { collides } from './collision.js'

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
    corn: t.uint16().default(0),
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
  const spec = MODELS[model]
  return new Vehicle({ id, model, owner, x, z, tool: spec.tool ?? (spec.kind === 'combine' ? 'header' : tool) })
}

export function parkSpot(vehicles, model, exclude) {
  const { x, z, width } = BUILDINGS.shed
  for (let i = 0; i < 8; i++) {
    const spot = {
      x: x - width / 2 + 2.5 + 5 * i,
      z: z + (model === 'semi' || model === 'wagon' ? 3 : 0),
      yaw: Math.PI,
    }
    const candidate = { ...spot, model, tool: exclude?.tool ?? 'cultivator' }
    if (!collides(candidate, vehicles, exclude)) return spot
  }
}

const recoveryTurns = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8].map(
  (step) => (step * Math.PI) / 8,
)
const recoveryPath = { clearance: 0.75, forward: 24 }

export function recoverSpot(vehicle, vehicles) {
  const { model, tool, yaw: oldYaw } = vehicle
  for (let radius = 4; radius <= 24; radius += 2) {
    for (let bearing = 0; bearing < 32; bearing++) {
      const offset = (bearing * Math.PI) / 16
      const angle = oldYaw + offset
      const x = vehicle.x + radius * Math.sin(angle)
      const z = vehicle.z + radius * Math.cos(angle)
      // Try facing away from the stuck position first, then look to either side.
      for (const turn of recoveryTurns) {
        const delta = offset + Math.PI + turn
        const yaw = oldYaw + Math.atan2(Math.sin(delta), Math.cos(delta))
        if (!collides({ x, z, yaw, model, tool }, vehicles, vehicle, recoveryPath)) return { x, z, yaw }
      }
    }
  }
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
  const speedLimit = v.down ? Math.min(4, model.speed) : model.speed
  const target = throttle * (throttle < 0 && model.kind !== 'drone' ? Math.min(4, speedLimit) : speedLimit) * (1 - 0.25 * load)
  const braking = v.speed * target < 0
  const acceleration = braking
    ? 6.4
    : !throttle
      ? 3.4
      : (2.65 * model.power) / (1 + load * 0.65 + (v.down ? 0.45 : 0))
  v.speed = approach(v.speed, target, acceleration / TICK_RATE)
  v.steer = approach(v.steer, input.steer, (input.steer ? 2.5 : 4) / TICK_RATE)
  if (!v.speed && (model.kind !== 'drone' || !v.steer)) return false
  const wheelbase = model.wheelbase ?? ({ semi: 4.8, combine: 3.7, mower: 1.36, drone: 2.85 }[model.kind] ?? 2.85)
  const angle = (v.steer * 0.61) / (1 + 0.005 * v.speed ** 2)
  const travel = v.speed / TICK_RATE
  const yaw = v.yaw - (model.kind === 'drone' ? (v.steer * 1.35) / TICK_RATE : (travel * Math.tan(angle)) / wheelbase)
  const x = v.x - travel * Math.sin(yaw),
    z = v.z - travel * Math.cos(yaw)
  const next = { model: v.model, tool: v.tool, x, z, yaw }
  if (collides(next, fleet, v, { previous: v })) {
    v.speed = 0
    return false
  }
  v.x = x
  v.z = z
  v.yaw = yaw
  return true
}
