import { schema, t } from '@colyseus/schema'
import {
  MODELS,
  TOOLS,
  SUPPLIES,
  TICK_RATE,
  PIT,
  GRAIN_PRICE,
  CORN_PRICE,
  TRANSFER_RADIUS,
  PIT_RADIUS,
  GRID_SIZE,
} from '../shared.js'
import { initialField, Land } from './land.js'
import { Vehicle, distance, drive, machine, parkSpot, recoverSpot } from './vehicle.js'

const Sign = schema({ x: t.float32(), z: t.float32(), text: t.string() }, 'Sign')
const FarmState = schema(
  {
    clock: t.float64().default(0),
    paused: t.boolean().default(false),
    money: t.number().default(500000),
    harvest: t.number().default(0),
    seed: t.number().default(600),
    cornSeed: t.number().default(300),
    grassSeed: t.number().default(250),
    spray: t.number().default(100),
    fertilizer: t.number().default(100),
    tools: t.map('uint8'),
    vehicles: t.map(Vehicle),
    signs: t.array(Sign),
    field: t.array('string'),
  },
  'FarmState',
)

const neutral = { throttle: 0, steer: 0 }
const axis = (n) => (Number.isFinite(n) ? Math.min(1, Math.max(-1, n)) : 0)
const unoccupied = {
  driver: '',
  seat: 0,
  speed: 0,
  steer: 0,
  down: false,
  dump: 0,
  transfer: false,
  transferTarget: '',
}

function newFarm() {
  const state = new FarmState()
  state.field.push(...initialField())
  state.tools.set('cultivator', 1)
  state.tools.set('drill', 2)
  const fleet = [
    machine('tractor1', 'cedar', 1, -20, 41, 'cultivator'),
    machine('tractor2', 'atlas', 2, -20, 52, 'drill'),
    machine('combine', 'combine', 0, 9, 44),
    machine('semi', 'semi', 0, 17, 44),
    machine('wagon', 'wagon', 0, 13, 51),
  ]
  for (const v of fleet) state.vehicles.set(v.id, v)
  return state
}

function restore(saved) {
  const { field, tools, signs, vehicles, ...totals } = saved.state
  if (
    saved.version !== 1 ||
    !Number.isSafeInteger(saved.tick) ||
    field.length !== GRID_SIZE ||
    !field.every((r) => r.length === GRID_SIZE && /^[.RSCGWNKgTM]+$/.test(r)) ||
    !vehicles.tractor1 ||
    !vehicles.tractor2 ||
    !Array.isArray(saved.growth)
  ) {
    throw new Error('Invalid Cedar Hollow save. Check SAVE_PATH or restore a backup.')
  }
  const state = new FarmState({ ...totals, paused: false })
  state.field.push(...field)
  for (const [id, seat] of Object.entries(tools)) state.tools.set(id, seat)
  for (const sign of signs) state.signs.push(new Sign(sign))
  for (const v of Object.values(vehicles)) state.vehicles.set(v.id, new Vehicle({ ...v, ...unoccupied }))
  return state
}

export class Farm {
  constructor(saved) {
    this.state = saved ? restore(saved) : newFarm()
    this.tick = saved?.tick ?? 0
    this.land = new Land(this.state, saved)
    this.operators = new Map()
    this.preferences = saved?.preferences ?? {}
    this.nextId = saved?.nextId ?? 1
  }

  snapshot() {
    const state = this.state.toJSON()
    for (const [id, v] of Object.entries(state.vehicles)) {
      if (v.trial) delete state.vehicles[id]
      else Object.assign(v, unoccupied)
    }
    return {
      version: 1,
      tick: this.tick,
      state,
      nextId: this.nextId,
      preferences: { ...this.preferences },
      growth: [...this.land.growth],
      treatments: [...this.land.treatments],
    }
  }

  available(v) {
    return v && !v.driver && !v.trial && ![...this.operators.values()].some((op) => op.held === v)
  }

  join(session, notice) {
    const seat = Array.from(this.operators.values()).some((op) => op.seat === 1) ? 2 : 1
    const vehicles = this.state.vehicles
    const preferred = vehicles.get(this.preferences[seat] || 'tractor' + seat)
    const choice = this.available(preferred)
      ? preferred
      : [...vehicles.values()].find((v) => this.available(v))
    const op = { session, seat, notice, input: neutral }
    this.operators.set(session, op)
    this.mount(op, choice)
  }

  mount(op, v) {
    if (op.vehicle) this.release(op)
    op.vehicle = v
    op.input = neutral
    v.driver = op.session
    v.seat = op.seat
    if (!v.trial) this.preferences[op.seat] = v.id
  }

  release(op) {
    const v = op.vehicle
    Object.assign(v, unoccupied)
    if (v.trial) {
      this.state.vehicles.delete(v.id)
      op.held = undefined
    }
  }

  leave(session) {
    const op = this.operators.get(session)
    if (!op) return
    this.release(op)
    this.operators.delete(session)
    if (this.operators.size === 0) this.state.paused = false
  }

  input(session, message) {
    const op = this.operators.get(session)
    if (!op || this.state.paused) return
    op.input = { steer: axis(message?.steer), throttle: axis(message?.throttle) }
    op.lastInput = this.tick
  }

  act(session, message) {
    const op = this.operators.get(session)
    if (!op || typeof message?.type !== 'string') return
    const s = this.state,
      v = op.vehicle,
      kind = MODELS[v.model].kind
    const { type, text } = message
    const id = typeof message.id === 'string' ? message.id : ''
    const notify = op.notice
    if (type === 'pause') {
      s.paused = !s.paused
      for (const player of this.operators.values()) player.input = neutral
      return
    }
    if (s.paused) return notify('Resume the farm first.')
    if (type === 'recover') {
      const spot = recoverSpot(v, s.vehicles)
      if (!spot) return notify('No clear drive-out path nearby.')
      op.input = neutral
      Object.assign(v, spot, { speed: 0, steer: 0, down: false, dump: 0, transfer: false, transferTarget: '' })
      return notify('Vehicle recovered to a clear spot.')
    }
    if (type === 'buy') return this.buy(op, id, message.supply === true)
    if (type === 'use') {
      const target = s.vehicles.get(id)
      if (target === v) return
      if (!this.available(target)) return notify('That vehicle is in use.')
      this.mount(op, target)
      return
    }
    if (v.trial) {
      if (type === 'return') this.mount(op, op.held)
      else notify('End your test drive before working the farm.')
      return
    }
    switch (type) {
      case 'trial': {
        if (!Object.hasOwn(MODELS, id) || !['tractor', 'utility'].includes(MODELS[id].kind))
          return notify('Choose a tractor or pickup to test.')
        const trial = machine('trial' + op.seat, id, op.seat, 47 + 8 * (op.seat - 1), -35)
        if ([...s.vehicles.values()].some((other) => distance(trial, other) < 5))
          return notify('Clear the test drive area first.')
        trial.yaw = Math.PI
        trial.trial = true
        op.held = v
        s.vehicles.set(trial.id, trial)
        this.mount(op, trial)
        break
      }
      case 'toggle':
        if (kind === 'semi' || kind === 'wagon') return this.dump(op)
        if (v.tool === 'none') return notify('Select an implement first.')
        v.down = !v.down
        break
      case 'tool':
      case 'cycle': {
        if (kind !== 'tractor') return notify('Use a tractor to switch implements.')
        const choices = [...s.tools.keys()].flatMap((tool) => tool === 'drill' ? ['drill', 'grassDrill'] : [tool])
        const selected = type === 'tool' ? id : choices[(choices.indexOf(v.tool) + 1) % choices.length]
        if (selected !== 'none' && !choices.includes(selected)) return notify('Purchase that implement first.')
        v.tool = selected
        v.down = false
        break
      }
      case 'park': {
        const spot = parkSpot(s.vehicles, v.model, v)
        if (!spot) return notify('No empty bays. Move a vehicle outside first.')
        Object.assign(v, spot, { speed: 0, steer: 0, down: false, dump: 0 })
        notify('Parked in the shed.')
        break
      }
      case 'sign': {
        const label =
          typeof text === 'string' &&
          text
            .replace(/[^\p{L}\p{N} .,'!&-]/gu, '')
            .trim()
            .slice(0, 22)
        if (!label) return notify('Enter a name for the field.')
        const nearby = s.signs.find((sign) => distance(v, sign) < 5)
        if (nearby) nearby.text = label
        else if (s.signs.length >= 32) return notify('Drive beside an existing sign to rename it.')
        else
          s.signs.push(new Sign({ x: v.x + 3 * Math.cos(v.yaw), z: v.z - 3 * Math.sin(v.yaw), text: label }))
        notify('Sign placed · ' + label)
        break
      }
      case 'transfer':
        this.transfer(op, id)
        break
      case 'dump':
        this.dump(op)
        break
    }
  }

  buy(op, id, supply) {
    const s = this.state
    const stock = (supply || !Object.hasOwn(TOOLS, id)) && Object.hasOwn(SUPPLIES, id)
    const model = Object.hasOwn(MODELS, id)
    const item = stock ? SUPPLIES[id] : model ? MODELS[id] : Object.hasOwn(TOOLS, id) && TOOLS[id]
    if (!item?.price) return
    if (s.money < item.price) return op.notice('Insufficient farm funds.')
    if (stock) s[id] += item.amount
    else if (model) {
      if ([...s.vehicles.values()].filter((v) => !v.trial).length >= 24)
        return op.notice('Fleet limit reached.')
      const spot = parkSpot(s.vehicles, id)
      if (!spot) return op.notice('No empty bays. Move a vehicle outside first.')
      const v = machine(
        'v' + this.nextId++,
        id,
        op.seat,
        spot.x,
        spot.z,
        item.kind === 'tractor' ? 'cultivator' : 'none',
      )
      v.yaw = spot.yaw
      s.vehicles.set(v.id, v)
    } else {
      if (s.tools.has(id)) return op.notice('Already in the shared shed.')
      s.tools.set(id, op.seat)
    }
    s.money -= item.price
    op.notice(item.name + (model ? ' delivered to the shed.' : ' purchased.'))
  }

  transfer(op, id) {
    const v = op.vehicle
    const combine = MODELS[v.model].kind === 'combine'
    if (!combine && v.model !== 'wagon') return op.notice('Transfer from a combine or wagon.')
    if (v.transfer) {
      v.transferTarget = ''
      v.transfer = false
      return
    }
    if (!v.grain) return op.notice('No grain to transfer.')
    const target = [...this.state.vehicles.values()]
      .filter(
        (other) =>
          (!id || id === other.id) &&
          distance(v, other) <= TRANSFER_RADIUS &&
          (other.model === 'semi' || (combine && other.model === 'wagon')) &&
          other.grain < MODELS[other.model].capacity &&
          !other.dump,
      )
      .sort((a, b) => distance(v, a) - distance(v, b))[0]
    if (!target)
      return op.notice('Bring a ' + (combine ? 'wagon or ' : '') + 'semi within 12 m.')
    if (v.dump) return
    v.transferTarget = target.id
    v.transfer = true
    op.notice('Unloading to ' + MODELS[target.model].name)
  }

  dump(op) {
    const v = op.vehicle
    if (!['semi', 'wagon'].includes(v.model)) return op.notice('Use a wagon or semi at the pit.')
    if (!v.grain) return op.notice('No grain to sell.')
    if (distance(v, PIT) > PIT_RADIUS) return op.notice('Drive onto the granary grate.')
    if (v.dump || v.transfer) return
    v.dump = 0.001
    v.speed = 0
  }

  unload(op) {
    const v = op.vehicle,
      s = this.state
    if (v.dump) {
      v.dump += 1 / (3 * TICK_RATE)
      if (v.dump >= 1) {
        const proceeds = (v.grain - v.corn) * GRAIN_PRICE + v.corn * CORN_PRICE
        const crop = !v.corn ? 'wheat' : v.corn === v.grain ? 'corn' : 'grain'
        s.money += proceeds
        v.grain = 0
        v.corn = 0
        v.dump = 0
        op.notice('Sold ' + crop + ' for $' + proceeds.toLocaleString('en-US'))
      }
    }
    if (!v.transfer) return
    const to = s.vehicles.get(v.transferTarget)
    const amount =
      to && !to.dump && distance(v, to) <= TRANSFER_RADIUS
        ? Math.min(1, v.grain, MODELS[to.model].capacity - to.grain)
        : 0
    if (amount > 0) {
      const corn = Math.min(v.corn, amount)
      v.grain -= amount
      to.grain += amount
      v.corn -= corn
      to.corn += corn
    }
    if (!amount || !v.grain || to.grain >= MODELS[to.model].capacity) {
      v.transfer = false
      v.transferTarget = ''
    }
  }

  step() {
    if (!this.operators.size || this.state.paused) return false
    this.state.clock = ++this.tick / TICK_RATE
    this.land.grow(this.tick)
    for (const op of this.operators.values()) {
      const v = op.vehicle
      const input = this.tick - op.lastInput > TICK_RATE / 2 ? neutral : op.input
      const moved = !v.dump && drive(v, input, this.state.vehicles)
      if ((moved || v.tool === 'droneSpray') && v.down) {
        const warning = this.land.work(v, this.tick)
        if (warning) op.notice(warning)
      }
      this.unload(op)
    }
    return true
  }
}
