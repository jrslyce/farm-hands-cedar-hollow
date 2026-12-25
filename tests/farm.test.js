import test from 'node:test'
import assert from 'node:assert/strict'
import { Farm } from '../server/farm.js'
import { collides } from '../server/collision.js'
import { GROWTH_SECONDS, CORN_SECONDS, GRASS_SECONDS, REGROW_SECONDS, MODELS, TOOLS, TICK_RATE, PIT, GRAIN_PRICE, CORN_PRICE, GRID_SIZE } from '../shared.js'

const act = (farm, type, id, seat = 'a') => farm.act(seat, { type, id })
const run = (farm, steps, inputs = {}) => {
  for (let i = 0; i < steps; i++) {
    for (const [session, input] of Object.entries(inputs)) farm.input(session, input)
    farm.step()
  }
}
const forward = { a: { throttle: 1 } }
const solo = () => {
  const farm = new Farm()
  farm.join('a', () => {})
  return farm
}

test('growth is based on active ticks and survives pause, empty time and reload', () => {
  const farm = solo()
  farm.join('b', () => {})
  act(farm, 'toggle')
  act(farm, 'toggle', '', 'b')
  run(farm, TICK_RATE * 7, { ...forward, b: { throttle: 1 } })
  const [[key, due]] = farm.land.growth
  const row = Math.floor(key / GRID_SIZE),
    col = key % GRID_SIZE
  const read = (f) => f.state.field[row][col]
  assert.equal(read(farm), 'G')
  act(farm, 'pause', '', 'b')
  const frozen = farm.snapshot()
  run(farm, GROWTH_SECONDS * TICK_RATE, forward)
  assert.deepEqual(farm.snapshot(), frozen)
  farm.leave('a')
  farm.leave('b')
  run(farm, GROWTH_SECONDS * TICK_RATE)
  assert.equal(farm.tick, frozen.tick)
  const restored = new Farm(JSON.parse(JSON.stringify(farm.snapshot())))
  restored.join('a', () => {})
  run(restored, due - restored.tick - 1)
  assert.equal(read(restored), 'G')
  restored.step()
  assert.equal(read(restored), 'W')
})

test('solo driver harvests then loads the wagon, loads the semi, drives to the pit and sells once', () => {
  const farm = solo(),
    s = farm.state
  const semi = s.vehicles.get('semi'),
    wagon = s.vehicles.get('wagon')
  act(farm, 'use', 'combine')
  act(farm, 'toggle')
  const combine = s.vehicles.get('combine')
  for (let i = 0; i < 900 && combine.z > -37; i++) run(farm, 1, forward)
  assert.equal(s.harvest, 240, 'all 40 rows of the 6 m swath cut')
  for (let i = 0; i < 900 && combine.z < 42; i++) run(farm, 1, { a: { throttle: -1 } })
  act(farm, 'toggle')
  run(farm, 30, { a: { throttle: 0 } })
  const total = s.harvest
  assert.ok(total > 0)
  act(farm, 'transfer', 'wagon')
  run(farm, 250)
  assert.equal(wagon.grain, total)
  act(farm, 'use', 'wagon')
  act(farm, 'transfer')
  run(farm, 250)
  assert.equal(semi.grain, total)
  assert.equal(wagon.grain, 0)
  act(farm, 'use', 'semi')
  act(farm, 'dump')
  assert.equal(semi.dump, 0, 'cannot cash out in the field')
  // Pull the trailer clear of the parked machinery before swinging east.
  run(farm, 130, { a: { throttle: 0.55 } })
  for (let i = 0; i < 400 && Math.hypot(semi.x - PIT.x, semi.z - PIT.z) > 4; i++) {
    const target = Math.atan2(semi.x - PIT.x, semi.z - PIT.z)
    run(farm, 1, { a: { throttle: 0.55, steer: (semi.yaw - target) * 2 } })
  }
  act(farm, 'toggle')
  run(farm, 45)
  assert.ok(semi.dump > 0.4)
  assert.equal(s.money, 500000)
  run(farm, 50)
  assert.equal(semi.grain, 0)
  assert.equal(s.money, 500000 + GRAIN_PRICE * total)
  act(farm, 'toggle')
  run(farm, 100)
  assert.equal(s.money, 500000 + GRAIN_PRICE * total)
})

test('loaded rigs can drive along the silo side of the pit and sell grain from either approach', () => {
  for (const [model, direction] of [['semi', 1], ['wagon', -1]]) {
    const farm = solo()
    const rig = farm.state.vehicles.get(model)
    Object.assign(rig, { x: PIT.x + 7.45, z: direction * 23, yaw: direction === 1 ? 0 : Math.PI, grain: 100 })
    act(farm, 'use', model)
    for (let i = 0; i < 280 && Math.abs(rig.z) > 2.5; i++) run(farm, 1, forward)
    assert.ok(Math.abs(rig.z) <= 2.5, model + ' reached the receiving pad')
    act(farm, 'toggle')
    run(farm, 100)
    assert.equal(rig.grain, 0)
    assert.equal(farm.state.money, 500000 + GRAIN_PRICE * 100)
    run(farm, 230, forward)
    assert.ok(rig.z * direction < -18, model + ' drove out past both bins')
  }
})

test('clear lanes beside buildings stay open and an overlapping saved tractor can back out', () => {
  const farm = solo()
  const tractor = farm.state.vehicles.get('tractor1')
  act(farm, 'tool', 'none')
  Object.assign(tractor, { x: 64.6, z: -70, yaw: Math.PI })
  run(farm, 220, forward)
  assert.ok(tractor.z > -43, 'open lane between the showroom and supply store')

  Object.assign(tractor, { x: 62, z: -13.7, yaw: -Math.PI / 2, speed: 0 })
  run(farm, 170, forward)
  assert.ok(tractor.x > 82, 'clear pavement around the end of the bins')

  Object.assign(tractor, { x: 62, z: 6, speed: 0 })
  run(farm, 110, forward)
  assert.ok(tractor.x > 66.8 && tractor.x < 67.4, 'the visible bin stops the tractor')

  Object.assign(tractor, { x: -56, z: -59.1, yaw: 0, speed: 0 })
  const restored = new Farm(JSON.parse(JSON.stringify(farm.snapshot())))
  restored.join('a', () => {})
  const savedTractor = restored.state.vehicles.get(tractor.id)
  run(restored, 20, forward)
  assert.equal(savedTractor.z, -59.1, 'cannot drive deeper into the rear wall')
  run(restored, 165, { a: { throttle: -1 } })
  assert.ok(savedTractor.z > -43, 'backed out through the open shed entrance')
})

test('recover moves only the requesting driver to a clear spot and keeps their grain', () => {
  const farm = solo()
  const notices = []
  farm.join('b', (message) => notices.push(message))
  const { vehicles, money } = farm.state
  const tractor = vehicles.get('tractor1')
  const wagon = vehicles.get('wagon')
  Object.assign(tractor, { x: 67, z: 6 })
  Object.assign(wagon, { x: 75, z: 6, grain: 120, speed: 3, steer: 0.5 })
  Object.assign(vehicles.get('semi'), { x: 65, z: 0 })
  act(farm, 'use', wagon.id, 'b')
  act(farm, 'transfer', 'semi', 'b')
  assert.equal(wagon.transfer, true)
  assert.ok(collides(wagon, vehicles, wagon), 'wagon starts inside a silo')
  farm.input('b', { throttle: 1, steer: 1 })

  const untouched = () => [...vehicles.values()].filter((v) => v !== wagon).map((v) => v.toJSON())
  const otherVehicles = untouched()
  act(farm, 'recover', tractor.id, 'b')
  assert.match(notices.at(-1), /Vehicle recovered/)
  const moved = Math.hypot(wagon.x - 75, wagon.z - 6)
  assert.ok(moved >= 4 && moved <= 24)
  assert.equal(collides(wagon, vehicles, wagon, { clearance: 0.75 }), false)
  assert.deepEqual(untouched(), otherVehicles)
  assert.equal(wagon.driver, 'b')
  assert.equal(wagon.grain, 120)
  assert.equal(wagon.transfer, false)
  assert.equal(farm.state.money, money)
  run(farm, 5)
  assert.equal(wagon.speed, 0)
  assert.equal(wagon.steer, 0)
  assert.equal(wagon.grain, 120)
})

test('recovered rigs can drive straight out from the shed, silos and fence', () => {
  const cases = [
    { id: 'tractor1', x: -56, z: -59.1, yaw: 0 },
    { id: 'semi', x: 68.5, z: 6, yaw: -Math.PI / 2 },
    { id: 'semi', x: 106, z: 79, yaw: -Math.PI / 2 },
  ]
  for (const { id, x, z, yaw } of cases) {
    const farm = solo()
    const { vehicles } = farm.state
    const rig = vehicles.get(id)
    act(farm, 'use', id)
    Object.assign(rig, { x, z, yaw })
    assert.ok(collides(rig, vehicles, rig), 'starts against an obstruction')

    act(farm, 'recover')
    const start = { x: rig.x, z: rig.z }
    assert.notEqual(rig.yaw, yaw, 'turned away from the obstructed heading')
    const travel = () => Math.hypot(rig.x - start.x, rig.z - start.z)
    for (let i = 0; i < 210 && travel() < 24; i++) run(farm, 1, forward)
    assert.ok(travel() >= 24, id + ' pulled forward 24 m without steering')
    if (id === 'tractor1') assert.ok(rig.z > -43, 'tractor made it through the shed entrance')
  }
})

test('server validates purchases, shares equipment, reserves test driver seats and cleans up trials', () => {
  const farm = solo(),
    s = farm.state
  farm.join('b', () => {})
  for (const id of ['__proto__', 'toString', 'invalid', null]) act(farm, 'buy', id)
  act(farm, 'buy', 'ridge', 'b')
  act(farm, 'buy', 'picker', 'b')
  act(farm, 'buy', 'picker')
  assert.equal(s.money, 500000 - MODELS.ridge.price - TOOLS.picker.price)
  const ridge = s.vehicles.get('v1')
  assert.equal(ridge.owner, 2)
  assert.equal(s.tools.get('picker'), 2)
  act(farm, 'use', ridge.id)
  act(farm, 'tool', 'picker')
  assert.equal(ridge.driver, 'a')
  assert.equal(ridge.tool, 'picker')
  act(farm, 'trial', 'atlas')
  act(farm, 'use', ridge.id, 'b')
  assert.equal(ridge.driver, '')
  const trial = s.vehicles.get('trial1')
  act(farm, 'toggle')
  run(farm, 20, forward)
  assert.ok(trial.speed > 0)
  assert.equal(trial.down, false)
  assert.ok(!farm.snapshot().state.vehicles.trial1)
  act(farm, 'return')
  assert.ok(!s.vehicles.has('trial1'))
  assert.equal(ridge.driver, 'a')
  run(farm, 100, forward)
  assert.ok(ridge.z > -43, 'new tractor can leave shed')
  act(farm, 'park')
  assert.equal(ridge.z, -52)
})

test('corn and grass grow on their own schedules, and the new equipment completes both jobs', () => {
  const farm = solo()
  const s = farm.state
  for (const id of ['cornPlanter', 'cornCombine', 'drone', 'mower']) act(farm, 'buy', id)
  const tractor = s.vehicles.get('tractor1')
  const [combine, drone, mower] = ['v1', 'v2', 'v3'].map((id) => s.vehicles.get(id))
  const cell = (x) => s.field[60][(x + 109) / 2]
  function seedAt(x, tool) {
    for (const implement of ['cultivator', tool]) {
      act(farm, 'tool', implement)
      Object.assign(tractor, { x, z: 7, speed: 0 })
      act(farm, 'toggle')
      run(farm, 1, forward)
    }
  }
  seedAt(-21, 'cornPlanter')
  seedAt(-13, 'grassDrill')
  assert.equal(cell(-21), 'N')
  assert.equal(cell(-13), 'g')
  assert.ok(s.cornSeed < 300 && s.grassSeed < 250)
  act(farm, 'use', drone.id)
  Object.assign(tractor, { x: -35, z: 4 })
  Object.assign(drone, { x: -21, z: 11 })
  act(farm, 'toggle')
  run(farm, 1)
  assert.ok(s.spray < 100)
  Object.assign(drone, { x: -30, z: 25 })

  const [cornDue, grassDue] = [-21, -13].map((x) => farm.land.growth.get(60 * GRID_SIZE + (x + 109) / 2))
  assert.ok(cornDue - grassDue >= (CORN_SECONDS - GRASS_SECONDS - 1) * TICK_RATE)
  run(farm, grassDue - farm.tick)
  assert.equal(cell(-13), 'T')
  assert.equal(cell(-21), 'N')
  act(farm, 'use', mower.id)
  Object.assign(mower, { x: -13, z: 11 })
  act(farm, 'toggle')
  run(farm, 1, forward)
  assert.equal(cell(-13), 'M')
  const mowedAt = farm.tick
  act(farm, 'use', combine.id)
  run(farm, mowedAt + REGROW_SECONDS * TICK_RATE - farm.tick)
  assert.equal(cell(-13), 'T')
  run(farm, cornDue - farm.tick)
  assert.equal(cell(-21), 'K')

  const wheat = s.vehicles.get('combine')
  wheat.tool = 'header'
  farm.land.process(wheat, farm.tick, 60, (-21 + 109) / 2)
  assert.equal(cell(-21), 'K')
  Object.assign(combine, { x: -21, z: 15, yaw: 0 })
  act(farm, 'toggle')
  run(farm, 1, forward)
  assert.equal(cell(-21), 'S')
  assert.ok(combine.corn >= 4)
  assert.equal(combine.corn, combine.grain)

  const semi = s.vehicles.get('semi')
  Object.assign(semi, { x: -12, z: 16, grain: 2 })
  const corn = combine.corn
  act(farm, 'transfer', 'semi')
  run(farm, 30)
  assert.equal(combine.corn, 0)
  assert.equal(semi.corn, corn)
  assert.equal(semi.grain, corn + 2)
  const saved = new Farm(JSON.parse(JSON.stringify(farm.snapshot())))
  assert.equal(saved.state.vehicles.get('semi').corn, corn)
  act(farm, 'use', 'semi')
  Object.assign(semi, PIT)
  const cash = s.money
  act(farm, 'dump')
  run(farm, 95)
  assert.equal(s.money, cash + corn * CORN_PRICE + 2 * GRAIN_PRICE)
  assert.equal(semi.corn, 0)
})

test('the Ranger and both pickups can be test-driven and purchased', () => {
  const farm = solo()
  for (const model of ['ranger', 'raptor', 'ford48']) {
    act(farm, 'trial', model)
    const trial = farm.state.vehicles.get('trial1')
    const z = trial.z
    run(farm, 75, forward)
    assert.ok(trial.z > z + 3, model)
    act(farm, 'return')
    assert.ok(!farm.state.vehicles.has('trial1'))
    act(farm, 'buy', model)
    assert.ok([...farm.state.vehicles.values()].some((v) => v.model === model))
  }
})

test('expansion requires rock removal, spray and fertilizer boost a single harvest only', () => {
  const farm = solo(),
    s = farm.state
  for (const id of ['picker', 'sprayer', 'fertilizer']) act(farm, 'buy', id)
  const row = s.field.findIndex((r, i) => i > 65 && r.indexOf('R', 4) < 28 && r.indexOf('R', 4) !== -1)
  const col = s.field[row].indexOf('R', 4)
  const x = col * 2 - 109,
    z = row * 2 - 109
  const work = (tool) => {
    const v = farm.operators.get('a').vehicle
    Object.assign(v, { x, z: z - 4, speed: 0 })
    act(farm, 'tool', tool)
    act(farm, 'toggle')
    run(farm, 1, forward)
  }
  work('cultivator')
  assert.equal(s.field[row][col], 'R')
  work('picker')
  assert.equal(s.field[row][col], '.')
  work('cultivator')
  assert.equal(s.field[row][col], 'C')
  work('drill')
  assert.equal(s.field[row][col], 'G')
  work('sprayer')
  work('fertilizer')
  const remaining = s.fertilizer
  work('fertilizer')
  assert.equal(s.fertilizer, remaining)
  farm.act('a', { type: 'sign', text: 'New Meadow' })
  act(farm, 'park')
  const restored = new Farm(farm.snapshot())
  assert.equal(restored.state.signs[0].text, 'New Meadow')
  restored.join('a', () => {})
  act(restored, 'use', 'combine')
  run(restored, GROWTH_SECONDS * TICK_RATE)
  const combine = restored.state.vehicles.get('combine')
  Object.assign(combine, { x, z: z + 4 })
  act(restored, 'toggle')
  run(restored, 1, forward)
  assert.equal(restored.state.field[row][col], 'S')
  assert.equal(restored.state.harvest, 4 * (100 - remaining))
  run(restored, 1, forward)
  assert.equal(restored.state.harvest, 4 * (100 - remaining))
})
