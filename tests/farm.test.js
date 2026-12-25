import test from 'node:test'
import assert from 'node:assert/strict'
import { Farm } from '../server/farm.js'
import { GROWTH_SECONDS, MODELS, TOOLS, TICK_RATE, PIT, GRAIN_PRICE, GRID_SIZE } from '../shared.js'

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
