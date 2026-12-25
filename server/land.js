import { GRID_SIZE, HALF, TILE_SIZE, GROWTH_SECONDS, TICK_RATE, MODELS, reserved } from '../shared.js'

const world = (index) => index * TILE_SIZE - HALF + TILE_SIZE / 2
const tile = (pos) => Math.floor((pos + HALF) / TILE_SIZE)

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
      if (ripeAt > tick) break // Map insertion order follows farm time
      write(this.farm.field, Math.floor(key / GRID_SIZE), key % GRID_SIZE, 'W')
      this.growth.delete(key)
    }
  }

  work(vehicle, tick) {
    const cos = Math.cos(vehicle.yaw),
      sin = Math.sin(vehicle.yaw)
    const header = vehicle.tool === 'header'
    const offset = header ? -4 : 4
    const cx = vehicle.x + sin * offset,
      cz = vehicle.z + cos * offset
    const radius = header ? 3 : 2
    // Footprint in implement space. Half-open intervals avoid an extra row on a tile boundary.
    for (let r = Math.max(0, tile(cz - 4)); r <= Math.min(GRID_SIZE - 1, tile(cz + 4)); r++) {
      for (let c = Math.max(0, tile(cx - 4)); c <= Math.min(GRID_SIZE - 1, tile(cx + 4)); c++) {
        const x = world(c),
          z = world(r)
        const across = cos * (x - cx) - sin * (z - cz)
        const along = sin * (x - cx) + cos * (z - cz)
        if (across < -radius || across >= radius || Math.abs(along) > 1.12 || reserved(x, z)) continue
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
        if (cell === '.' || cell === 'S') write(field, row, col, 'C')
        break
      case 'drill':
        if (cell !== 'C') break
        if (!farm.seed) return 'Out of seed. Refill at the shop.'
        farm.seed--
        write(field, row, col, 'G')
        this.growth.set(key, tick + GROWTH_SECONDS * TICK_RATE)
        break
      case 'sprayer':
      case 'fertilizer': {
        const spray = v.tool === 'sprayer'
        const flag = spray ? 1 : 2,
          stock = spray ? 'spray' : 'fertilizer'
        if (cell !== 'G' || flags & flag) break
        if (!farm[stock]) return 'Out of ' + stock + '. Refill at the shop.'
        farm[stock]--
        this.treatments.set(key, flags | flag)
        break
      }
      case 'header': {
        if (cell !== 'W') break
        const yieldAmount = 2 + (flags & 1) + (flags >> 1)
        if (v.grain + yieldAmount > MODELS[v.model].capacity)
          return 'Tank full. Transfer grain to a wagon or semi.'
        v.grain += yieldAmount
        farm.harvest += yieldAmount
        write(field, row, col, 'S')
        this.treatments.delete(key)
      }
    }
  }
}
