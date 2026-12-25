// Catalog identifiers are stable save-file keys. Distances are metres and speed is m/s.
export const MODELS = {
  cedar: {
    name: 'Cedar 145',
    kind: 'tractor',
    price: 86000,
    color: '#368446',
    capacity: 0,
    speed: 10,
    power: 1,
  },
  atlas: {
    name: 'Atlas 190',
    kind: 'tractor',
    price: 124000,
    color: '#b83924',
    capacity: 0,
    speed: 11,
    power: 1.2,
  },
  ridge: {
    name: 'Ridge 260',
    kind: 'tractor',
    price: 159000,
    color: '#276199',
    capacity: 0,
    speed: 12,
    power: 1.4,
  },
  combine: {
    name: 'Harvest 660',
    kind: 'combine',
    price: 220000,
    color: '#e4ad24',
    capacity: 360,
    speed: 7,
    power: 0.9,
  },
  wagon: {
    name: 'Auger wagon + tractor',
    kind: 'wagon',
    price: 128000,
    color: '#428440',
    capacity: 600,
    speed: 9,
    power: 1,
  },
  semi: {
    name: 'Grain semi',
    kind: 'semi',
    price: 135000,
    color: '#922f25',
    capacity: 1200,
    speed: 14,
    power: 0.9,
  },
}

export const TOOLS = {
  cultivator: { name: 'Cultivator', price: 14500, color: '#aa3222' },
  drill: { name: 'Seed drill', price: 24000, color: '#d39016' },
  picker: { name: 'Rock picker', price: 7800, color: '#cd6924' },
  sprayer: { name: 'Sprayer', price: 11500, color: '#549cca' },
  fertilizer: { name: 'Fertilizer spreader', price: 9800, color: '#609536' },
  header: { name: 'Wheat header', price: 0, color: '#e4ad24' },
  none: { name: 'No implement', price: 0, color: '#888888' },
}

export const SUPPLIES = {
  seed: { name: 'Wheat seed', price: 900, amount: 500 },
  spray: { name: 'Crop spray', price: 500, amount: 500 },
  fertilizer: { name: 'Fertilizer', price: 600, amount: 500 },
}

export const GROWTH_SECONDS = 60
export const TICK_RATE = 30
export const PIT = { x: 60, z: 0 }
export const GRAIN_PRICE = 10
export const TRANSFER_RADIUS = 12
export const PIT_RADIUS = 9
export const GRID_SIZE = 110
export const TILE_SIZE = 2
export const HALF = (GRID_SIZE * TILE_SIZE) / 2

export function reserved(x, z) {
  return (
    (x >= -79 && x <= -33 && z >= -64 && z <= -40) ||
    (x >= 37 && x <= 92 && z >= -68 && z <= -40) ||
    (x >= 48 && x <= 85 && Math.abs(z) <= 16) ||
    (x >= 36 && x <= 44 && z >= -40 && z <= 100) ||
    (x >= -80 && x <= 96 && Math.abs(z + 42) <= 2) ||
    (x >= 66 && x <= 76 && z >= -43 && z <= -37)
  )
}
