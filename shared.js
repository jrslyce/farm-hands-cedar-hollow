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
  cornCombine: { name: 'Copper 720 Corn Combine', kind: 'combine', tool: 'cornHeader', price: 149000, color: '#bc4932', capacity: 480, speed: 7.5, power: 1 },
  drone: { name: 'Ag Spray Drone', kind: 'drone', tool: 'droneSpray', price: 18000, color: '#daa645', capacity: 0, speed: 11, power: 1.6 },
  mower: { name: 'Riding Lawn Mower', kind: 'mower', tool: 'mow', price: 5800, color: '#bc5a28', capacity: 0, speed: 5, power: 0.8 },
  ranger: { name: 'Polaris Ranger', kind: 'utility', price: 18500, color: '#6c754d', capacity: 0, speed: 17, power: 1.7, wheelbase: 2.06, size: [1.65, 3.07] },
  raptor: { name: '2020 Ford F-150 Raptor', kind: 'utility', price: 62000, color: '#36688b', capacity: 0, speed: 24, power: 2.2, wheelbase: 3.71, size: [2.2, 5.89] },
  ford48: { name: '1948 Ford F-1', kind: 'utility', price: 28000, color: '#6b9c84', capacity: 0, speed: 17, power: 1.35, wheelbase: 2.9, size: [1.92, 4.81] },
}

export const TOOLS = {
  cultivator: { name: 'Cultivator', price: 14500, color: '#aa3222' },
  drill: { name: 'Seed drill', price: 24000, color: '#d39016' },
  picker: { name: 'Rock picker', price: 7800, color: '#cd6924' },
  sprayer: { name: 'Sprayer', price: 11500, color: '#549cca' },
  fertilizer: { name: 'Fertilizer spreader', price: 9800, color: '#609536' },
  header: { name: 'Wheat header', price: 0, color: '#e4ad24' },
  cornPlanter: { name: 'Corn planter', price: 24800, color: '#3d8553' },
  grassDrill: { name: 'Seed drill · Grass', color: '#d39016' },
  cornHeader: { name: 'Corn head', color: '#bc4932' },
  droneSpray: { name: 'Aerial sprayer', color: '#d7ad54' },
  mow: { name: 'Mower deck', color: '#bc5a28' },
  none: { name: 'No implement', price: 0, color: '#888888' },
}

export const SUPPLIES = {
  seed: { name: 'Wheat seed', price: 900, amount: 500 },
  cornSeed: { name: 'Corn seed', price: 1100, amount: 500 },
  grassSeed: { name: 'Grass seed', price: 650, amount: 500 },
  spray: { name: 'Crop spray', price: 500, amount: 500 },
  fertilizer: { name: 'Fertilizer', price: 600, amount: 500 },
}

export const GROWTH_SECONDS = 60
export const TICK_RATE = 30
export const PIT = { x: 60, z: 0 }
export const GRAIN_PRICE = 10
export const CORN_PRICE = 14
export const GRASS_SECONDS = 22
export const CORN_SECONDS = 75
export const REGROW_SECONDS = 45
export const DRONE_HEIGHT = 4.2
export const TRANSFER_RADIUS = 12
export const PIT_RADIUS = 9
export const GRID_SIZE = 110
export const TILE_SIZE = 2
export const HALF = (GRID_SIZE * TILE_SIZE) / 2
export const FARM_FENCE = HALF + 1

export const BUILDINGS = {
  shed: { x: -56, z: -52, width: 40, depth: 18 },
  showroom: { x: 52, z: -56, width: 22, depth: 14 },
  supply: { x: 79, z: -56, width: 18, depth: 14 },
}

// Ground footprints measured after placing the grain-silos GLB.
export const GRANARY = {
  x: 75,
  z: 0,
  yaw: -Math.PI / 2,
  scale: 1.2,
  bins: [-6, 6].map((z) => ({ x: 75, z, radius: 5.45 })),
  tower: { x: 74.5, z: 0, width: 2.8, depth: 2.5 },
}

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
