import * as T from 'three'
import { DRONE_HEIGHT } from '../shared.js'

export const yardCabs = {
  ranger: [-0.35, 1.65, 0.05],
  raptor: [-0.48, 1.78, 0.12],
  ford48: [-0.43, 1.67, 0.07],
  mower: [0, 1.35, 0.34],
  drone: [0, DRONE_HEIGHT + 0.34, -0.32],
}

const trim = 0x202725
const steel = 0x838d8a
const cream = 0xe8ddbb
const light = 0xf2eed5
const red = 0x942823

// Rounded, asymmetric profiles distinguish a stamped hood from a square chassis box.
function shell(sections) {
  const corners = [
    [-0.78, 0],
    [-1, 0.22],
    [-1, 0.65],
    [-0.74, 1],
    [0.74, 1],
    [1, 0.65],
    [1, 0.22],
    [0.78, 0],
  ]
  const pos = [],
    index = []
  for (const [z, w, base, top] of sections)
    for (const [x, y] of corners) pos.push(x * w, base + y * (top - base), z)
  for (let i = 1; i < sections.length; i++) {
    for (let c = 0; c < 8; c++) {
      const a = (i - 1) * 8 + c,
        b = (i - 1) * 8 + ((c + 1) % 8)
      index.push(a, a + 8, b, b, a + 8, b + 8)
    }
  }
  const last = (sections.length - 1) * 8
  for (let c = 1; c < 7; c++) index.push(0, c, c + 1, last, last + c + 1, last + c)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

function wheels(
  root,
  batch,
  steps,
  { x, z, radius, width, rims, tread, rearRadius = radius, rearWidth = width, rearX = x },
) {
  for (const front of [true, false]) {
    const r = front ? radius : rearRadius
    const t = front ? width : rearWidth
    for (const side of [-1, 1]) {
      const joint = new T.Group()
      joint.position.set(side * (front ? x : rearX), r, front ? -z : z)
      root.add(joint)
      const wheel = batch(joint, ({ rod, box }) => {
        rod(trim, r * 0.96, [-t / 2, 0, 0], [t / 2, 0, 0], 24)
        rod(rims, r * 0.59, [-t * 0.53, 0, 0], [t * 0.53, 0, 0], 18)
        rod(steel, r * 0.28, [-t * 0.56, 0, 0], [t * 0.56, 0, 0], 12)
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI) / 8
          box(tread, t * 0.9, r * 0.06, r * 0.2, 0, Math.cos(a) * r * 0.965, Math.sin(a) * r * 0.965, a)
        }
      })
      steps.push((dt, v) => {
        if (front) joint.rotation.y = (-v.steer * 0.61) / (1 + 0.005 * v.speed ** 2)
        wheel.rotation.x -= (dt * v.speed) / r
      })
    }
  }
}

function cab(root, batch, glass, { width, cowl, front, roofFront, roofBack, back, roof, color, classic }) {
  const w = width / 2,
    top = w * 0.83
  batch(root, ({ box, part, rod }) => {
    if (classic) {
      part(
        shell([
          [roofFront - 0.12, top * 0.91, roof - 0.055, roof + 0.02],
          [roofFront + 0.13, top * 1.08, roof - 0.052, roof + 0.13],
          [roofBack - 0.13, top * 1.08, roof - 0.052, roof + 0.12],
          [roofBack + 0.09, top * 0.93, roof - 0.045, roof + 0.035],
        ]),
        color,
        0,
        0,
        0,
      )
      rod(color, 0.031, [0, cowl, front - 0.012], [0, roof, roofFront - 0.016])
    } else {
      box(color, top * 2.07, 0.105, roofBack - roofFront + 0.16, 0, roof, (roofBack + roofFront) / 2)
      box(red, 0.29, 0.045, 0.035, 0, roof - 0.035, roofBack + 0.085)
    }
    for (const d of [-1, 1]) {
      rod(color, 0.044, [d * w, cowl, front], [d * top, roof, roofFront])
      rod(color, 0.051, [d * w, cowl, back], [d * top, roof, roofBack])
      rod(trim, 0.027, [d * w, cowl, front], [d * w, cowl, back])
    }
  })
  const g = new T.BufferGeometry()
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [
        -w,
        cowl,
        front,
        w,
        cowl,
        front,
        top,
        roof,
        roofFront,
        -top,
        roof,
        roofFront,
        -w,
        cowl,
        back,
        w,
        cowl,
        back,
        top,
        roof,
        roofBack,
        -top,
        roof,
        roofBack,
      ],
      3,
    ),
  )
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2])
  g.computeVertexNormals()
  glass(g)
}

export function makeYardRig(root, batch, steps, glass, model, color) {
  if (model === 'ranger') {
    batch(root, ({ box, rod, part }) => {
      box(trim, 1.38, 0.18, 2.68, 0, 0.48, 0)
      part(
        shell([
          [-1.51, 0.67, 0.5, 0.77],
          [-1.1, 0.77, 0.54, 0.97],
          [-0.52, 0.72, 0.54, 1],
        ]),
        color,
        0,
        0,
        0,
      )
      box(trim, 1.45, 0.22, 0.13, 0, 0.65, -1.48)
      box(steel, 0.44, 0.12, 0.06, 0, 0.61, -1.56)
      box(trim, 1.42, 0.18, 1.08, 0, 0.79, 0.97)
      box(trim, 1.44, 0.3, 0.09, 0, 0.98, 1.51)
      box(trim, 1.52, 0.09, 1.21, 0, 1.91, -0.08)
      for (const d of [-1, 1]) {
        box(light, 0.37, 0.1, 0.035, d * 0.47, 0.79, -1.52)
        box(red, 0.17, 0.09, 0.035, d * 0.59, 0.96, 1.57)
        box(trim, 0.08, 0.27, 1.02, d * 0.7, 0.98, 0.97)
        box(color, 0.1, 0.43, 0.84, d * 0.69, 0.8, -0.018)
        box(trim, 0.57, 0.12, 0.48, d * 0.34, 0.87, 0.06)
        box(trim, 0.54, 0.47, 0.13, d * 0.34, 1.1, 0.31, -0.12)
        rod(trim, 0.043, [d * 0.68, 0.82, -0.57], [d * 0.68, 1.9, -0.43])
        rod(trim, 0.046, [d * 0.68, 0.85, 0.72], [d * 0.68, 1.9, 0.42])
        rod(trim, 0.034, [d * 0.68, 1.9, -0.43], [d * 0.68, 1.9, 0.42])
      }
    })
    wheels(root, batch, steps, {
      x: 0.69,
      z: 1.03,
      radius: 0.351,
      width: 0.235,
      rims: steel,
      tread: 0x333b37,
    })
    return
  }

  if (model === 'mower') {
    batch(root, ({ box, part, rod }) => {
      box(trim, 0.83, 0.16, 1.95, 0, 0.31, 0.04)
      part(
        shell([
          [-1.2, 0.29, 0.4, 0.75],
          [-1, 0.4, 0.37, 0.93],
          [-0.28, 0.37, 0.39, 0.97],
        ]),
        color,
        0,
        0,
        0,
      )
      box(trim, 0.49, 0.24, 0.085, 0, 0.58, -1.16)
      box(light, 0.49, 0.08, 0.06, 0, 0.73, -1.21)
      box(trim, 0.49, 0.17, 0.47, 0, 0.8, 0.32)
      box(trim, 0.47, 0.39, 0.13, 0, 0.96, 0.52, -0.12)
      box(color, 1.06, 0.13, 0.71, 0, 0.65, 0.59)
      rod(trim, 0.033, [0, 0.56, -0.37], [0, 0.94, -0.2])
    })
    const deck = batch(root, ({ part, box }) => {
      for (const d of [-1, 1]) part(new T.CylinderGeometry(0.48, 0.52, 0.14, 16), 0xc49540, d * 0.37, 0, 0)
      box(0xc49540, 1.42, 0.12, 0.61, 0, 0, 0.04)
      box(trim, 0.36, 0.11, 0.46, 0.88, 0, -0.03)
    })
    deck.position.y = 0.22
    steps.push((dt, v) => (deck.position.y = T.MathUtils.damp(deck.position.y, v.down ? 0.15 : 0.28, 6, dt)))
    wheels(root, batch, steps, {
      x: 0.41,
      z: 0.69,
      radius: 0.22,
      width: 0.16,
      rearX: 0.47,
      rearRadius: 0.32,
      rearWidth: 0.23,
      rims: cream,
      tread: 0x343b31,
    })
    return
  }

  const modern = model === 'raptor'
  const nose = modern ? -2.93 : -2.39,
    tail = -nose
  const roof = modern ? 1.99 : 1.93
  const w = modern ? 1.09 : 0.93
  const cabBack = modern ? 0.94 : 0.78
  batch(root, ({ part, box, rod }) => {
    box(trim, w * 1.56, 0.22, tail - nose - 0.3, 0, 0.48, 0)
    const profiles = modern
      ? [
          [nose + 0.1, 0.94, 0.61, 1.22],
          [-2.32, 0.99, 0.62, 1.41],
          [-1.35, 1.01, 0.63, 1.42],
          [-0.78, w, 0.63, 1.44],
          [cabBack, w, 0.65, 1.39],
        ]
      : [
          [nose, 0.52, 0.57, 1.16],
          [-2.15, 0.65, 0.57, 1.39],
          [-1.43, 0.73, 0.55, 1.47],
          [-0.83, 0.88, 0.53, 1.48],
          [cabBack, 0.88, 0.54, 1.35],
        ]
    part(shell(profiles), color, 0, 0, 0)
    box(modern ? trim : steel, w * 1.86, 0.16, 0.22, 0, 0.55, nose)
    box(modern ? trim : steel, w * 1.83, 0.15, 0.19, 0, 0.57, tail)
    box(trim, modern ? 1.38 : 0.91, modern ? 0.4 : 0.3, 0.09, 0, 0.96, nose + 0.015)
    for (let i = 0; i < 5; i++)
      box(modern ? 0x42494a : cream, modern ? 1.3 : 0.95, 0.025, 0.067, 0, 0.82 + i * 0.061, nose - 0.03)
    const bed = tail - cabBack
    box(modern ? trim : 0x7b5030, w * 1.73, 0.1, bed, 0, 0.78, cabBack + bed / 2)
    if (!modern)
      for (let i = -3; i <= 3; i++) box(cream, 0.018, 0.018, bed - 0.12, i * 0.2, 0.84, cabBack + bed / 2)
    box(color, w * 1.78, 0.42, 0.12, 0, 1, tail - 0.035)
    for (const d of [-1, 1]) {
      box(color, 0.13, 0.42, bed, d * w * 0.87, 1, cabBack + bed / 2)
      box(trim, 0.135, 0.045, bed, d * w * 0.87, 1.23, cabBack + bed / 2)
      box(red, 0.15, 0.19, 0.045, d * w * 0.87, 1.04, tail + 0.024)
      if (modern) {
        box(light, 0.2, 0.26, 0.047, d * 0.85, 1.04, nose + 0.016)
        box(light, 0.22, 0.027, 0.043, d * 0.83, 1.2, nose + 0.008)
        box(trim, 0.08, 0.11, (tail - nose) * 0.69, d * 1.02, 0.54, 0)
        for (const h of [-0.52, 0.48]) box(trim, 0.049, 0.039, 0.16, d * w, 1.2, h)
        rod(trim, 0.026, [d * 0.87, 1.42, 0.05], [d * 1.1, 1.71, 0.06])
        box(trim, 0.15, 0.11, 0.19, d * 1.15, 1.71, 0.06)
        for (const z of [-1.85, 1.85]) {
          part(new T.TorusGeometry(0.47, 0.057, 5, 16, Math.PI), trim, d * 1.057, 0.49, z, 0, Math.PI / 2)
        }
      } else {
        for (const z of [-1.46, 1.46])
          part(new T.SphereGeometry(1, 14, 9).scale(0.27, 0.34, 0.65), color, d * 0.77, 0.72, z)
        rod(steel, 0.1, [d * 0.73, 0.95, -2.12], [d * 0.73, 0.95, -2.23])
        rod(light, 0.084, [d * 0.73, 0.95, -2.205], [d * 0.73, 0.95, -2.245])
        box(trim, 0.27, 0.075, 1.18, d * 0.76, 0.53, 0.03)
        box(steel, 0.04, 0.039, 0.13, d * 0.89, 1.24, 0.44)
      }
    }
    box(trim, modern ? 1.63 : 1.48, 0.17, 0.41, 0, 1.26, -0.59)
    box(modern ? trim : cream, 1.37, 0.15, 0.45, 0, 0.96, 0.3)
    box(modern ? trim : cream, 1.37, 0.46, 0.14, 0, 1.2, 0.49)
  })
  cab(root, batch, glass, {
    width: modern ? 1.87 : 1.64,
    cowl: modern ? 1.39 : 1.34,
    front: modern ? -0.96 : -0.77,
    roofFront: modern ? -0.55 : -0.51,
    roofBack: modern ? 0.83 : 0.6,
    back: cabBack,
    roof,
    color,
    classic: !modern,
  })
  wheels(
    root,
    batch,
    steps,
    modern
      ? { x: 0.9, z: 1.855, radius: 0.438, width: 0.315, rims: 0x363d3d, tread: 0x363d39 }
      : { x: 0.755, z: 1.45, radius: 0.37, width: 0.2, rims: cream, tread: 0x333835 },
  )
}

export function makeSprayDrone(root, batch, steps) {
  const air = new T.Group()
  root.add(air)
  batch(air, ({ box, rod, part }) => {
    part(new T.SphereGeometry(1, 18, 12).scale(0.36, 0.24, 0.53), 0xead9b5, 0, 0.26, 0)
    box(0xd7a746, 0.65, 0.19, 0.39, 0, 0.47, -0.1)
    box(trim, 0.32, 0.16, 0.18, 0, 0.31, -0.53)
    rod(0x87babb, 0.095, [0, 0.31, -0.6], [0, 0.31, -0.65])
    for (const d of [-1, 1]) {
      rod(trim, 0.035, [d * 0.53, 0.02, -0.59], [d * 0.53, 0.02, 0.67])
      for (const z of [-1, 1]) rod(steel, 0.026, [d * 0.26, 0.27, z * 0.35], [d * 0.54, 0.025, z * 0.48])
      rod(steel, 0.039, [0, 0.12, 0.23], [d * 1.31, 0.12, 0.23])
      for (const z of [-1, 1]) rod(trim, 0.063, [d * 0.25, 0.36, z * 0.12], [d * 0.91, 0.44, z * 0.72])
      for (let i = 1; i <= 4; i++) box(0x76a8a8, 0.08, 0.065, 0.08, d * i * 0.3, 0.075, 0.23)
    }
  })
  for (const x of [-0.91, 0.91])
    for (const z of [-0.72, 0.72]) {
      const rotor = batch(air, ({ part, box }) => {
        part(new T.CylinderGeometry(0.104, 0.125, 0.12, 16), trim, 0, 0, 0)
        box(trim, 0.79, 0.02, 0.07, 0, 0.068, 0)
        box(0xb8aaa0, 0.06, 0.021, 0.068, 0.35, 0.069, 0)
        box(0xb8aaa0, 0.06, 0.021, 0.068, -0.35, 0.069, 0)
      })
      rotor.position.set(x, 0.46, z)
      steps.push((dt, v) => (rotor.rotation.y += v.driver ? dt * 38 * Math.sign(x * z) : 0))
    }
  const geo = new T.BufferGeometry()
  const dots = new T.Float32BufferAttribute(new Float32Array(300), 3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position', dots)
  const mat = new T.PointsMaterial({
    color: 0xccecf1,
    size: 0.13,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  })
  const mist = new T.Points(geo, mat)
  mist.frustumCulled = false
  air.add(mist)
  let time = 0
  steps.push((dt, v) => {
    air.position.y = T.MathUtils.damp(air.position.y, v.driver ? DRONE_HEIGHT : 0, 5, dt)
    air.rotation.x = T.MathUtils.damp(air.rotation.x, v.speed * 0.026, 5, dt)
    air.rotation.z = T.MathUtils.damp(air.rotation.z, v.steer * 0.21, 6, dt)
    mist.visible = v.down && air.position.y > 1
    if (!mist.visible) return
    time += dt
    for (let i = 0; i < dots.count; i++) {
      const f = (i / dots.count + time * 1.18) % 1
      const x = ((i % 8) - 3.5) * 0.33 + f * Math.sin(i * 5.93) * 2.56
      dots.setXYZ(i, x, -air.position.y * f, 0.23 + v.speed * f * 0.3 + 0.48 * Math.cos(i * 1.62) * f)
    }
    dots.needsUpdate = true
  })
  return { geo, mat }
}
