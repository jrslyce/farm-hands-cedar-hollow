import { GRID_SIZE, HALF, TILE_SIZE, GROWTH_SECONDS, CORN_SECONDS, GRASS_SECONDS, REGROW_SECONDS, TICK_RATE, MODELS, reserved } from '../shared.js'

const world = (index) => index * TILE_SIZE - HALF + TILE_SIZE / 2
const tile = (pos) => Math.floor((pos + HALF) / TILE_SIZE)
const mature = { G: 'W', N: 'K', g: 'T', M: 'T' }
const planting = {
  drill: ['seed', 'G', GROWTH_SECONDS],
  cornPlanter: ['cornSeed', 'N', CORN_SECONDS],
  grassDrill: ['grassSeed', 'g', GRASS_SECONDS],
}

function initialCell(x, z) {
  if (Math.abs(x) < 30 && Math.abs(z) < 40) return x < 0 ? 'S' : 'W'
  // Deterministic, sparse stones on virgin land. Keep the starter lineup clear.
  if (reserved(x, z) || (Math.abs(x) < 32 && z < 65 && z > 39)) return '.'
  return Math.abs(Math.sin(x * 178.37 + z * 456.92) * 813.295) % 1 < 0.022 ? 'R' : '.'
}

export function initialField() {
  return Array.from({ length: GRID_SIZE }, (_, row) =>
    Array.from({ length: GRID_SIZE }, (_, col) => initialCell(world(col), world(row))).join(''),
  )
}

function write(field, row, col, value) {
  const line = field[row]
  field[row] = line.slice(0, col) + value + line.slice(col + 1)
}

// Timing and treatment flags stay server-side. Only changed field rows cross the wire.
export class Land {
  constructor(farm, saved) {
    this.farm = farm
    this.growth = new Map(saved?.growth)
    this.treatments = new Map(saved?.treatments)
  }

  grow(tick) {
    for (const [key, ripeAt] of this.growth) {
      if (ripeAt > tick) continue
      const row = Math.floor(key / GRID_SIZE), col = key % GRID_SIZE
      const stage = mature[this.farm.field[row]?.[col]]
      if (stage) write(this.farm.field, row, col, stage)
      this.growth.delete(key)
    }
  }

  work(vehicle, tick) {
    const cos = Math.cos(vehicle.yaw),
      sin = Math.sin(vehicle.yaw)
    const header = vehicle.tool === 'header' || vehicle.tool === 'cornHeader'
    const aerial = vehicle.tool === 'droneSpray'
    const mowing = vehicle.tool === 'mow'
    const offset = aerial || mowing ? 0 : header ? -4 : 4
    const cx = vehicle.x + sin * offset,
      cz = vehicle.z + cos * offset
    const radius = aerial ? 4 : header ? 3 : mowing ? 1 : 2
    const length = aerial ? 1.6 : 1.12
    const reach = radius + length
    // Footprint in implement space. Half-open intervals avoid an extra row on a tile boundary.
    for (let r = Math.max(0, tile(cz - reach)); r <= Math.min(GRID_SIZE - 1, tile(cz + reach)); r++) {
      for (let c = Math.max(0, tile(cx - reach)); c <= Math.min(GRID_SIZE - 1, tile(cx + reach)); c++) {
        const x = world(c),
          z = world(r)
        const across = cos * (x - cx) - sin * (z - cz)
        const along = sin * (x - cx) + cos * (z - cz)
        if (across < -radius || across >= radius || Math.abs(along) > length || reserved(x, z)) continue
        const warning = this.process(vehicle, tick, r, c)
        if (warning) {
          vehicle.down = false
          return warning
        }
      }
    }
  }

  process(v, tick, row, col) {
    const farm = this.farm,
      field = farm.field,
      cell = field[row][col]
    const key = row * GRID_SIZE + col
    const flags = this.treatments.get(key) || 0
    switch (v.tool) {
      case 'picker':
        if (cell === 'R') write(field, row, col, '.')
        break
      case 'cultivator':
        if ('.STMg'.includes(cell)) {
          write(field, row, col, 'C')
          this.growth.delete(key)
        }
        break
      case 'drill':
      case 'cornPlanter':
      case 'grassDrill': {
        if (cell !== 'C' && !(v.tool === 'grassDrill' && cell === 'S')) break
        const [stock, stage, seconds] = planting[v.tool]
        if (!farm[stock]) return 'Out of seed. Refill at the shop.'
        farm[stock]--
        write(field, row, col, stage)
        this.growth.set(key, tick + seconds * TICK_RATE)
        break
      }
      case 'mow':
        if (cell !== 'T' && cell !== '.') break
        write(field, row, col, 'M')
        this.growth.set(key, tick + REGROW_SECONDS * TICK_RATE)
        break
      case 'sprayer':
      case 'droneSpray':
      case 'fertilizer': {
        const spray = v.tool !== 'fertilizer'
        const flag = spray ? 1 : 2,
          stock = spray ? 'spray' : 'fertilizer'
        if ((cell !== 'G' && cell !== 'N') || flags & flag) break
        if (!farm[stock]) return 'Out of ' + stock + '. Refill at the shop.'
        farm[stock]--
        this.treatments.set(key, flags | flag)
        break
      }
      case 'header':
      case 'cornHeader': {
        const corn = v.tool === 'cornHeader'
        if (cell !== (corn ? 'K' : 'W')) break
        const yieldAmount = (corn ? 3 : 2) + (flags & 1) + (flags >> 1)
        if (v.grain + yieldAmount > MODELS[v.model].capacity)
          return 'Tank full. Transfer grain to a wagon or semi.'
        v.grain += yieldAmount
        if (corn) v.corn += yieldAmount
        farm.harvest += yieldAmount
        write(field, row, col, 'S')
        this.treatments.delete(key)
      }
    }
  }
}
