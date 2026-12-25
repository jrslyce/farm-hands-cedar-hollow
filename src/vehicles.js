import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TOOLS, MODELS } from '../shared.js'
import { makeSprayDrone, makeYardRig, yardCabs } from './yard-vehicles.js'

let loader, textures, ready
const assets = {}
export function farmTextureLoader(renderer) {
  textures ??= new KTX2Loader()
    .setTranscoderPath('/vehicles/basis/')
    .setWorkerLimit(2)
    .detectSupport(renderer)
  return textures
}
export function vehicleLoader(renderer) {
  loader ??= new GLTFLoader().setKTX2Loader(farmTextureLoader(renderer)).setMeshoptDecoder(MeshoptDecoder)
  return loader
}

export function loadVehicles(renderer) {
  const names = ['tractor', 'combine', 'semi', 'trailer']
  ready ??= Promise.all(
    [...names, ...names.map((n) => n + '-far'), 'drill', 'cultivator'].map(async (name) => {
      const { scene } = await vehicleLoader(renderer).loadAsync('/vehicles/' + name + '.glb')
      scene.getObjectByName('trailer')?.removeFromParent()
      prepareCab(scene, name)
      scene.traverse((m) => {
        if (!m.isMesh) return
        if (m.material.transmission) m.material.transmission = 0
        if (m.material.name === 'glass') {
          // Transmission would render the world again in every viewport.
          m.material = new T.MeshStandardMaterial({
            color: 0x94b8ca,
            transparent: true,
            opacity: 0.2,
            roughness: 0.08,
            depthWrite: false,
          })
        } else m.castShadow = m.receiveShadow = true
      })
      assets[name] = scene
    }),
  )
  return ready
}

const point = (...p) => new T.Vector3(...p)
const falloff = new Uint8Array(64 * 64 * 4)
for (let j = 0; j < 64; j++)
  for (let i = 0; i < 64; i++) {
    const r2 = ((i - 31.5) ** 2 + (j - 31.5) ** 2) / 1024
    falloff.set([255, 255, 255, 255 * Math.max(0, 1 - r2) ** 2], (j * 64 + i) * 4)
  }
const softDisc = new T.DataTexture(falloff, 64, 64)
softDisc.magFilter = T.LinearFilter
softDisc.needsUpdate = true
const cabs = {
  tractor: point(0, 2.32, 0.75),
  combine: point(0, 3.53, -0.68),
  semi: point(-0.58, 2.4, -2.3),
}

// The source GLBs bake a fixed steering wheel into the cab. Remove only those
// triangles (in source metres) before sharing the mesh between all instances.
function prepareCab(scene, name) {
  const regions = {
    tractor: [-0.23, 1.64, -0.33, 0.23, 2.17, 0.155],
    combine: [-0.22, 3.07, 0.96, 0.22, 3.55, 1.4],
    semi: [0.26, 1.75, 6.48, 0.89, 2.28, 7.04],
    trailer: [0.08, -0.01, 3.26, 0.39, 0.46, 3.59],
    'trailer-far': [0.08, -0.01, 3.26, 0.39, 0.46, 3.59],
  }
  const region = regions[name]
  if (!region) return
  scene.updateMatrixWorld()
  const body = scene.getObjectByName('body')
  const { index, attributes } = body.geometry
  const box = new T.Box3(point(...region.slice(0, 3)), point(...region.slice(3)))
  const v = point(),
    kept = []
  const inside = (i) =>
    box.containsPoint(v.fromBufferAttribute(attributes.position, i).applyMatrix4(body.matrixWorld))
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2)
    if (!(inside(a) && inside(b) && inside(c))) kept.push(a, b, c)
  }
  body.geometry.setIndex(kept)
}

// Retain the source occlusion, weathering and highlight detail under fleet paint.
function paintBody(mesh, type, color, materials) {
  const cache = new Map()
  mesh.traverse((m) => {
    if (!m.isMesh || !m.material.name.includes('body')) return
    if (!cache.has(m.material)) {
      const mat = m.material.clone()
      const paint = new T.Color(color)
      const mask = {
        tractor: 'smoothstep(.009,.023,p.g - max(p.r,p.b))',
        combine: 'smoothstep(.18,.44,p.g)',
        semi: 'smoothstep(.01,.036,p.b - p.r)',
      }[type]
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.enamel = { value: paint }
        shader.fragmentShader =
          'uniform vec3 enamel;\n' +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
          vec3 p = diffuseColor.rgb;
          float coat = ${mask};
          diffuseColor.rgb = mix(p, enamel * clamp(max(max(p.r,p.g),p.b) * ${type === 'combine' ? '1.65' : '8.0'},.12,2.0),coat);`,
          )
      }
      mat.customProgramCacheKey = () => type + '-paint'
      cache.set(m.material, mat)
      materials.add(mat)
    }
    m.material = cache.get(m.material)
  })
}

export function makeVehicle(kind, color, tool, modelId) {
  const type = kind === 'wagon' ? 'tractor' : kind
  const root = new T.Group()
  const authored = kind === 'utility' || kind === 'mower'
  const cab = cabs[type]?.clone() ?? point(...yardCabs[modelId])
  const steps = [],
    materials = new Set(),
    geometries = new Set(),
    augers = []
  const steel = 0x989898,
    rubber = 0x25282b,
    iron = 0x41484c,
    ivory = 0xebe5d1,
    orange = 0xff9f19
  // Keep the chassis grounded even when the two cameras are far apart and
  // the shared sunlight shadow map is covering a very large area.
  function contact(width, depth, z) {
    const geo = new T.PlaneGeometry(width, depth).rotateX(-Math.PI / 2)
    const mat = new T.MeshBasicMaterial({
      color: 0x1c160b,
      map: softDisc,
      transparent: true,
      depthWrite: false,
      opacity: 0.59,
    })
    geometries.add(geo)
    materials.add(mat)
    const shadow = new T.Mesh(geo, mat)
    shadow.position.set(0, 0.09, z)
    root.add(shadow)
  }
  if (type === 'combine') contact(5.9, 11, 1.5)
  else if (type === 'semi') contact(4.4, 11, -1.63)
  else if (authored) contact((MODELS[modelId].size?.[0] ?? 1.65) * 1.4, (MODELS[modelId].size?.[1] ?? 2.6) * 1.3, 0)
  else if (kind === 'drone') contact(3, 3, 0)
  else contact(4.4, 6.7, 0)
  if (kind === 'semi' || kind === 'wagon') contact(4.3, 9.2, 7.3)
  function batch(parent, draw) {
    const pieces = []
    function part(geometry, tint, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry
      g.deleteAttribute('uv')
      g.deleteAttribute('color')
      g.deleteAttribute('tangent')
      const c = new T.Color(tint)
      const values = new Float32Array(g.attributes.position.count * 3)
      for (let i = 0; i < values.length; i += 3) c.toArray(values, i)
      g.setAttribute('color', new T.BufferAttribute(values, 3))
      g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
      pieces.push(g)
    }
    function box(tint, w, h, d, ...p) {
      part(new T.BoxGeometry(w, h, d), tint, ...p)
    }
    function rod(tint, r, a, b, sides = 10) {
      const A = point(...a),
        B = point(...b)
      const g = new T.CylinderGeometry(r, r, A.distanceTo(B), sides)
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(point(0, 1, 0), B.clone().sub(A).normalize()))
      part(g, tint, ...A.lerp(B, 0.5).toArray())
    }
    draw({ part, box, rod })
    const geometry = mergeGeometries(pieces)
    const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.18 })
    geometries.add(geometry)
    materials.add(material)
    const mesh = new T.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  function rig(type, shift) {
    const lod = new T.LOD()
    root.add(lod)
    lod.rotation.y = Math.PI
    lod.position.z = shift
    for (const far of [false, true]) {
      const mesh = assets[type + (far ? '-far' : '')].clone()
      if (type !== 'trailer') paintBody(mesh, type, color, materials)
      lod.addLevel(mesh, far ? 32 : 0, 0.08)
      const get = (name) => mesh.getObjectByName(name)
      for (const axle of ['F', 'M', 'R'])
        for (const side of ['L', 'R']) {
          const wheel = get('wheel_' + axle + side)
          if (!wheel) continue
          if (type === 'tractor' && modelId === 'ridge' && axle === 'R') {
            const twin = wheel.children[0].clone()
            twin.position.x += side === 'L' ? 0.64 : -0.64
            wheel.add(twin)
          }
          const back = get('steer_' + axle + side)
          const radius = (back || wheel).position.y
          wheel.rotation.order = 'YXZ'
          steps.push((dt, v) => {
            wheel.rotation.x += (dt * v.speed) / radius
            const angle = (v.steer * 0.61) / (1 + 0.005 * v.speed ** 2)
            if (back) back.rotation.y = angle
            else if (axle === 'F' && type !== 'combine' && type !== 'trailer') wheel.rotation.y = -angle
          })
        }
      if (type === 'combine') {
        augers.push(get('unloading_auger'))
        const header = get('header'),
          reel = get('reel'),
          auger = get('header_auger')
        header.scale.x = 0.78
        if (tool === 'cornHeader') {
          get('header_mesh').visible = reel.visible = auger.visible = false
          batch(header, ({ box, rod, part }) => {
            box(rubber, 7.55, 0.64, 0.49, 0, -0.43, 1.08)
            box(color, 7.55, 0.17, 1.38, 0, -0.65, 2.13)
            rod(steel, 0.22, [-3.65, -0.37, 1.7], [3.65, -0.37, 1.7], 14)
            for (let i = -4; i <= 4; i++) {
              const x = i * 0.887
              part(new T.ConeGeometry(0.49, 2.67, 4, 1, false, Math.PI / 4).scale(1, 1, .56), color, x, -.69, 3.32, Math.PI / 2)
              box(orange, .23, .16, .24, x, -.71, 4.46)
            }
          })
        }
        for (const side of ['L', 'R']) {
          const barrel = get('header_ram_' + side + '_barrel')
          const rod = get('header_ram_' + side + '_rod')
          barrel.position.x *= header.scale.x
          const extension = point(),
            axis = point(0, 0, 1)
          steps.push(() => {
            extension
              .copy(rod.position)
              .multiply(header.scale)
              .applyQuaternion(header.quaternion)
              .add(header.position)
              .sub(barrel.position)
            barrel.scale.z = extension.length() / 1.14
            barrel.quaternion.setFromUnitVectors(axis, extension.normalize())
            rod.quaternion.copy(header.quaternion).invert().multiply(barrel.quaternion)
            rod.scale.z = barrel.scale.z
          })
        }
        steps.push((dt, v) => {
          header.rotation.x = T.MathUtils.damp(header.rotation.x, v.down ? 0.02 : -0.19, 5, dt)
          if (v.down) {
            reel.rotation.x += 2.3 * dt
            auger.rotation.x -= 6 * dt
          }
        })
      }
      if (type === 'trailer') {
        const bed = get('bed'),
          gate = get('tailgate')
        const rod = get('tip_ram_rod')
        const load = batch(bed, ({ box, part }) => {
          box(0xbf892b, 2.28, 1.22, 5.94, 0, 0.72, 3.16)
          const mound = new T.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)
          mound.scale(1.12, 0.22, 2.96)
          part(mound, 0xe6b14d, 0, 1.33, 3.16)
        })
        const start = point(0, 0.92, 2.36)
        const upper = point(),
          extension = point()
        const barrel = get('tip_ram_barrel')
        const y = point(0, 1, 0)
        steps.push((dt, v) => {
          const raised = Math.min(1, v.dump * 2, (1 - v.dump) * 5)
          bed.rotation.x = -0.74 * raised
          gate.rotation.x = 1.74 * raised
          load.visible = v.grain > 0 && v.dump < 0.8
          load.scale.y = (0.16 + (0.84 * v.grain) / MODELS[kind].capacity) * Math.min(1, (0.8 - v.dump) * 2)
          upper.copy(rod.position).applyQuaternion(bed.quaternion).add(bed.position)
          extension.subVectors(upper, start)
          barrel.scale.y = Math.max(1, extension.length() / 0.76)
          barrel.quaternion.setFromUnitVectors(y, extension.normalize())
          rod.quaternion.copy(bed.quaternion).invert().multiply(barrel.quaternion)
          rod.scale.y = barrel.scale.y
        })
      }
    }
  }
  if (kind === 'drone') {
    const { geo, mat } = makeSprayDrone(root, batch, steps)
    geometries.add(geo)
    materials.add(mat)
    return {
      root, cab,
      update(dt, v) { for (const step of steps) step(dt, v) },
      dispose() {
        root.removeFromParent()
        for (const material of materials) material.dispose()
        for (const geometry of geometries) geometry.dispose()
      },
    }
  }
  if (authored) {
    makeYardRig(root, batch, steps, (geometry) => {
      const material = new T.MeshStandardMaterial({ color: 0x6791a2, roughness: .18, transparent: true, opacity: .34, depthWrite: false, side: T.DoubleSide })
      geometries.add(geometry)
      materials.add(material)
      root.add(new T.Mesh(geometry, material))
    }, modelId, color)
  } else rig(type, type === 'semi' ? 4 : 0)
  if (kind === 'wagon' || kind === 'semi') rig('trailer', kind === 'semi' ? 6.65 : 6.25)
  if (kind === 'wagon') {
    batch(root, ({ rod }) => {
      rod(iron, 0.16, [-0.56, 0.87, 4.05], [-1.43, 3.21, 4.05])
      rod(color, 0.165, [-0.61, 1.01, 4.05], [-1.37, 3.05, 4.05])
    })
    const pipe = batch(root, ({ rod }) => {
      rod(color, 0.135, [0, 0, 0], [0, 0.82, 4.34])
      rod(iron, 0.143, [0, 0.37, 1.96], [0, 0.43, 2.28])
      rod(rubber, 0.155, [0, 0.85, 4.34], [0, 0.57, 4.34])
    })
    pipe.position.set(-1.43, 3.21, 4.05)
    augers.push(pipe)
  }
  if (kind === 'semi') {
    // Extend the tractor's rear hitch to the grain trailer's ring eye.
    batch(root, ({ box, rod }) => {
      box(iron, 0.56, 0.17, 0.55, 0, 0.48, 2.45)
      rod(steel, 0.072, [0, 0.35, 2.45], [0, 0.64, 2.45])
      rod(iron, 0.07, [0, 0.46, 2.45], [0, 1.04, 2.13])
    })
  }
  if (augers.length || kind === 'semi') {
    const stream = new T.BufferGeometry()
    const pts = new T.BufferAttribute(new Float32Array(360 * 3), 3).setUsage(T.DynamicDrawUsage)
    stream.setAttribute('position', pts)
    const grain = new T.Points(stream, new T.PointsMaterial({ color: 0xffc462, size: 0.064 }))
    grain.frustumCulled = false
    grain.visible = false
    root.add(grain)
    materials.add(grain.material)
    geometries.add(stream)
    const from = point(),
      to = point(),
      diff = point(),
      up = point(0, 1, 0)
    const combine = kind === 'combine'
    const pivot = combine ? point(-1.3, 3.2, 2.79) : point(-1.43, 3.21, 4.05)
    let time = 0,
      angle = 0,
      pitch = 0,
      length = 1
    steps.push((dt, v, fleet) => {
      const other = v.transfer && fleet?.get(v.transferTarget)
      const dumping = v.dump > 0.28 && v.dump < 0.8
      grain.visible = !!other || dumping
      if (other) {
        const bedOffset = other.model === 'semi' ? 7.44 : 7.04
        to.set(
          Math.sin(other.yaw) * bedOffset + other.x - v.x,
          2.32,
          Math.cos(other.yaw) * bedOffset + other.z - v.z,
        )
        to.applyAxisAngle(up, -v.yaw)
        diff.subVectors(to, pivot)
      }
      const target = other ? Math.atan2(diff.x, diff.z) - (combine ? Math.PI : 0) : 0
      const delta = target - angle
      angle += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 7))
      pitch = T.MathUtils.damp(pitch, other ? -0.3 : 0, 7, dt)
      length = T.MathUtils.damp(
        length,
        other ? T.MathUtils.clamp(diff.length() / 4.34, 0.79, 1.72) : 1,
        6,
        dt,
      )
      for (const pipe of augers) {
        pipe.rotation.set(pitch, angle, 0, 'YXZ')
        pipe.scale.z = length
      }
      if (!grain.visible) return
      if (dumping) {
        from.set(0, 1.42, kind === 'semi' ? 10.78 : 10.38)
        to.copy(from).add(point(0, -1.42, 0.84))
      } else {
        from.set(combine ? 0.32 : 0, 0.56, 4.34 * length).applyQuaternion(augers[0].quaternion)
        if (combine) from.applyAxisAngle(up, Math.PI)
        from.add(pivot)
      }
      time += dt
      const radius = dumping ? 0.38 : 0.096
      for (let i = 0; i < pts.count; i++) {
        const f = (i / pts.count + time * 1.37) % 1
        const spread = radius * Math.sin(261.5 * i)
        pts.setXYZ(
          i,
          from.x + (to.x - from.x) * f + spread,
          from.y + (to.y - from.y) * f * f,
          from.z + (to.z - from.z) * f + 0.094 * Math.cos(461 * i),
        )
      }
      pts.needsUpdate = true
    })
  }
  const consoleRoot = new T.Group()
  consoleRoot.position.copy(cab).add(point(0, -0.41, -0.53))
  const dashLod = new T.LOD()
  dashLod.addLevel(consoleRoot, 0)
  dashLod.addLevel(new T.Group(), 22)
  root.add(dashLod)
  // Select visibility per viewport. The operator is in the other camera's
  // sight line even when their own camera is at the eye point.
  const operator = new T.LOD(),
    figure = new T.Group()
  operator.position.copy(cab)
  operator.addLevel(new T.Group(), 0)
  operator.addLevel(figure, 0.45)
  operator.addLevel(new T.Group(), 35)
  root.add(operator)
  const jacket = 0x425b72,
    skin = 0xc78e64,
    cap = 0xc17834
  batch(figure, ({ part, rod }) => {
    function oval(c, x, y, z, a, b, d) {
      part(new T.SphereGeometry(1, 12, 8).scale(a, b, d), c, x, y, z)
    }
    oval(jacket, 0, -0.43, 0.065, 0.225, 0.32, 0.17)
    rod(skin, 0.074, [0, -0.21, 0.08], [0, -0.06, 0.08])
    oval(skin, 0, -0.027, 0.084, 0.113, 0.153, 0.128)
    oval(0x4c3323, 0, -0.015, 0.134, 0.119, 0.129, 0.114)
    oval(cap, 0, 0.048, 0.084, 0.134, 0.086, 0.15)
    oval(cap, 0, 0.027, -0.046, 0.118, 0.013, 0.111)
    for (const d of [-1, 1]) {
      oval(skin, 0.11 * d, -0.03, 0.075, 0.02, 0.035, 0.022)
      oval(jacket, 0.177 * d, -0.25, 0.043, 0.085, 0.091, 0.095)
      rod(jacket, 0.075, [0.184 * d, -0.235, 0.046], [0.257 * d, -0.456, -0.136])
      oval(jacket, 0.257 * d, -0.456, -0.136, 0.077, 0.077, 0.077)
      rod(jacket, 0.066, [0.257 * d, -0.456, -0.136], [0.217 * d, -0.364, -0.448])
      oval(0x98623b, 0.19 * d, -0.369, -0.531, 0.05, 0.062, 0.06)
      rod(0x344353, 0.026, [0.105 * d, -0.148, 0.058], [0.13 * d, -0.43, 0.203])
    }
  })
  steps.push((dt, v) => {
    operator.visible = !!v.driver
  })
  const plane = new T.Group()
  plane.rotation.x = -0.72
  consoleRoot.add(plane)
  const wheel = batch(plane, ({ part, rod, box }) => {
    part(new T.TorusGeometry(0.204, 0.017, 8, 40), rubber)
    part(new T.TorusGeometry(0.204, 0.0177, 8, 3, 0.12), orange, 0, 0, 0, 0, 0, 1.51)
    for (const a of [0.16, Math.PI - 0.16, -Math.PI / 2]) {
      box(rubber, 0.17, 0.041, 0.023, 0.11 * Math.cos(a), 0.11 * Math.sin(a), 0, 0, 0, a)
      box(steel, 0.103, 0.016, 0.007, 0.118 * Math.cos(a), 0.118 * Math.sin(a), 0.014, 0, 0, a)
    }
    rod(rubber, 0.073, [0, 0, -0.042], [0, 0, 0.02], 20)
    rod(steel, 0.048, [0, 0, 0.02], [0, 0, 0.025], 20)
    rod(color, 0.042, [0, 0, 0.025], [0, 0, 0.028], 20)
    for (let i = -1; i <= 1; i++)
      box(ivory, 0.009, 0.041 - 0.01 * Math.abs(i), 0.003, i * 0.014, 0, 0.03, 0, 0, -0.23)
  })
  batch(consoleRoot, ({ rod, box }) => {
    rod(rubber, 0.046, [0, -0.23, -0.18], [0, 0, 0])
    box(rubber, 0.4, 0.24, 0.23, 0, -0.215, -0.212)
    rod(iron, 0.009, [0, -0.12, -0.1], [-0.24, -0.08, -0.1])
    rod(rubber, 0.017, [-0.185, -0.089, -0.1], [-0.247, -0.079, -0.1])
    rod(iron, 0.013, [0.28, -0.45, 0], [0.31, -0.08, -0.03])
    rod(orange, 0.036, [0.31, -0.12, -0.03], [0.31, -0.06, -0.03])
    box(iron, 0.215, 0.178, 0.04, 0.335, 0.035, -0.22, -0.47, -0.28)
  })
  // The driver's body and cockpit fittings are enclosed by the cab shadow.
  for (const interior of [figure, consoleRoot]) interior.traverse((object) => (object.castShadow = false))
  // A small in-cab display remains legible under changing outdoor lighting.
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 196
  const ctx = canvas.getContext('2d')
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  const panel = new T.Mesh(
    new T.PlaneGeometry(0.193, 0.154),
    new T.MeshBasicMaterial({ map: texture, toneMapped: false }),
  )
  geometries.add(panel.geometry)
  materials.add(panel.material)
  panel.position.set(0.329, 0.047, -0.198)
  panel.rotation.set(-0.47, -0.28, 0, 'YXZ')
  consoleRoot.add(panel)
  let shown = ''
  steps.push((dt, v) => {
    wheel.rotation.z = -v.steer * 2.55
    const speed = Math.round(Math.abs(v.speed) * 3.6)
    const state = v.speed < -0.05 ? 'R' : v.speed > 0.05 ? 'D' : 'N'
    if (shown === speed + state + v.down) return
    shown = speed + state + v.down
    ctx.fillStyle = '#182326'
    ctx.fillRect(0, 0, 256, 196)
    ctx.fillStyle = '#97cd99'
    ctx.font = 'bold 26px sans-serif'
    ctx.fillText('CEDAR  /  ' + state, 18, 33)
    ctx.fillStyle = '#fcf7de'
    ctx.font = 'bold 98px monospace'
    ctx.fillText(String(speed).padStart(2, '0'), 12, 132)
    ctx.font = '28px sans-serif'
    ctx.fillText('km/h', 142, 126)
    ctx.fillStyle = '#485451'
    ctx.fillRect(18, 156, 220, 17)
    ctx.fillStyle = v.down ? '#eea039' : '#a9da89'
    ctx.fillRect(18, 156, Math.min(220, 18 + speed * 4), 17)
    texture.needsUpdate = true
  })

  if (type === 'tractor') {
    batch(root, ({ box, rod, part }) => {
      for (const d of [-1, 1]) {
        // Axle guards, access steps, marker lights and rear hydraulic couplers.
        box(rubber, 0.27, 0.47, 0.12, 0.83 * d, 0.68, -0.125)
        for (let i = 0; i < 3; i++)
          box(steel, 0.31, 0.04, 0.34, (0.92 - i * 0.06) * d, 0.43 + 0.21 * i, -0.125)
        box(rubber, 0.29, 0.112, 0.089, 0.925 * d, 1.32, 1.65)
        box(0xe22f20, 0.164, 0.079, 0.09, 0.89 * d, 1.32, 1.657)
        box(orange, 0.082, 0.079, 0.09, 1.024 * d, 1.32, 1.657)
        box(iron, 0.086, 0.55, 0.16, 0.27 * d, 0.75, 1.42)
        rod(steel, 0.036, [0.27 * d, 0.68, 1.51], [0.27 * d, 0.68, 1.73])
        rod(iron, 0.042, [0.27 * d, 0.87, 1.47], [0.32 * d, 0.47, 1.94])
      }
      const beacon = modelId === 'atlas' ? [-1, 1] : [1]
      for (const d of beacon) {
        rod(rubber, 0.096, [0.6 * d, 2.69, 0.96], [0.6 * d, 2.78, 0.96], 14)
        rod(orange, 0.081, [0.6 * d, 2.78, 0.96], [0.6 * d, 2.916, 0.96], 14)
        rod(0xffce5a, 0.078, [0.6 * d, 2.915, 0.96], [0.6 * d, 2.928, 0.96], 14)
      }
      // Reflective slow-moving vehicle triangle.
      part(new T.CylinderGeometry(0.25, 0.25, 0.025, 3), 0xdc4020, 0, 1.32, 1.47, Math.PI / 2, 0, Math.PI)
      part(new T.CylinderGeometry(0.19, 0.19, 0.03, 3), orange, 0, 1.32, 1.47, Math.PI / 2, 0, Math.PI)
      if (modelId === 'atlas') {
        box(color, 1.32, 0.46, 0.62, 0, 0.62, -2.43)
        for (let i = -2; i <= 2; i++) box(rubber, 0.063, 0.36, 0.64, i * 0.2, 0.62, -2.43)
      }
    })
  }
  if (kind === 'tractor' && tool && !['none', 'header'].includes(tool)) {
    const drillTool = tool === 'drill' || tool === 'grassDrill'
    const lift = new T.Group(),
      implement = new T.Group()
    implement.name = 'storedTool'
    lift.position.set(0, 0.46, 2.02)
    lift.rotation.x = -0.36
    implement.position.set(0, -0.46, 1.98)
    root.add(lift)
    lift.add(implement)
    steps.push((dt, v) => {
      lift.rotation.x = T.MathUtils.damp(lift.rotation.x, v.down ? 0 : -0.36, 6, dt)
    })
    const paint = TOOLS[tool].color
    batch(root, ({ box, rod }) => {
      box(iron, 0.77, 0.1, 0.14, 0, 0.46, 1.99)
      rod(steel, 0.063, [0, 0.37, 2.02], [0, 0.58, 2.02])
    })
    batch(implement, ({ part, box, rod }) => {
      for (const d of [-1, 1]) {
        rod(paint, 0.064, [0, 0.46, -1.98], [0.82 * d, 0.73, -0.18])
        rod(iron, 0.043, [0.28 * d, 0.52, -1.46], [0.28 * d, 0.92, -0.28])
        rod(rubber, 0.02, [0.08 * d, 0.45, -1.94], [0.23 * d, 0.49, -0.42])
        // Reflectors on the rear edge of the boom.
        box(rubber, 0.21, 0.14, 0.048, 1.83 * d, 0.78, 0.08)
        box(0xe33d16, 0.16, 0.086, 0.027, 1.83 * d, 0.78, 0.115)
      }
      box(paint, 3.96, 0.125, 0.14, 0, 0.73, 0)
      if (tool === 'cultivator' || drillTool) {
        // Refit the CAD sections for a four-metre pass. The original static
        // transport wheels are replaced with live pivots below.
        const model = assets[drillTool ? 'drill' : tool]
        const drill = drillTool
        const scale = drill ? 1.36 : 1.72
        model.traverse((m) => {
          if (!m.isMesh || m.name.includes('wheel') || m.name === 'tongue' || m.name === 'drawbar') return
          const g = m.geometry.clone().applyMatrix4(m.matrixWorld)
          g.scale(drill ? 2.1 : 1.73, scale, 1.73)
          if (!drill && /standard|sweep/.test(m.name)) g.translate(0, -0.055, 0)
          part(g, /standard|row-unit|sweep/.test(m.name) ? iron : m.name.includes('tube') ? ivory : paint)
        })
        if (drill) {
          box(iron, 3.12, 0.055, 1.15, 0, 1.468, -0.076)
          box(paint, 3, 0.036, 1.056, 0, 1.51, -0.076)
          box(ivory, 3.04, 0.125, 0.036, 0, 1.29, 0.478)
          box(steel, 3.43, 0.05, 0.34, 0, 0.73, 0.77)
          for (let i = -4; i <= 4; i++) {
            const x = i * 0.428
            rod(iron, 0.026, [x, 0.22, 0.34], [x, 0.72, 0.7])
            rod(rubber, 0.028, [x, 0.19, 0.35], [x * 0.74, 0.9, 0.53])
            box(iron, 0.021, 0.03, 1.11, x * 0.77, 1.535, -0.076)
          }
          for (const d of [-1, 1]) {
            rod(steel, 0.023, [1.54 * d, 0.75, 0.87], [1.54 * d, 1.33, 0.87])
            box(iron, 0.1, 0.064, 0.79, 1.54 * d, 0.73, 0.44)
          }
          rod(steel, 0.023, [-1.54, 1.33, 0.87], [1.54, 1.33, 0.87])
        } else {
          for (const z of [-0.53, 0.49]) box(paint, 3.91, 0.096, 0.093, 0, 0.73, z)
          for (let i = -4; i <= 4; i++) {
            const x = 0.412 * i
            box(paint, 0.086, 0.102, 1.18, x, 0.73, 0)
            // C-shaped spring shanks and staggered second-row sweeps.
            rod(iron, 0.038, [x, 0.63, -0.48], [x, 0.74, -0.51])
            rod(iron, 0.038, [x, 0.62, -0.48], [x, 0.38, -0.27])
            rod(iron, 0.038, [x, 0.39, -0.27], [x, 0.02, -0.42])
            box(steel, 0.18, 0.025, 0.24, x, 0.017, -0.45, -0.19)
            for (let j = 0; j < 4; j++)
              part(
                new T.TorusGeometry(0.083, 0.016, 4, 10),
                iron,
                x + 0.035 * j - 0.05,
                0.66,
                -0.48,
                0,
                Math.PI / 2,
              )
            rod(steel, 0.026, [x, 0.54, 0.49], [x, 0.82, 0.49])
            rod(iron, 0.021, [x, 0.76, 0.49], [x, 0.14, 0.63])
          }
          for (const d of [-1, 1]) rod(iron, 0.04, [1.87 * d, 0.72, 0.49], [1.87 * d, 0.24, 0.91])
        }
      } else if (tool === 'cornPlanter') {
        box(iron, 3.78, .16, .24, 0, .46, .35)
        rod(steel, .06, [-1.89,.91,.12], [1.89,.91,.12])
        for (let i = 0; i < 6; i++) {
          const x = (i - 2.5) * .59
          box(paint, .43, .56, .64, x, .95, .36)
          box(ivory, .46, .08, .67, x, 1.28, .36)
          rod(iron, .046, [x,.72,.36], [x,.24,.67])
          rod(steel, .23, [x-.041,.25,.65], [x+.041,.25,.65], 16)
          for (const d of [-1, 1])
            rod(rubber, .15, [x+d*.103-.035,.16,1.04], [x+d*.103+.035,.16,1.04], 12)
        }
      } else if (tool === 'sprayer') {
        rod(ivory, 0.51, [-0.87, 1.22, 0], [0.87, 1.22, 0], 24)
        rod(iron, 0.21, [0, 1.7, 0], [0, 1.805, 0])
        for (const d of [-1, 1]) {
          part(new T.TorusGeometry(0.51, 0.037, 6, 22), paint, 0.57 * d, 1.22, 0, 0, Math.PI / 2)
          rod(paint, 0.037, [0.55 * d, 1.18, 0.52], [1.94 * d, 0.58, 0.65])
          rod(steel, 0.035, [0.84 * d, 0.72, -0.19], [0.84 * d, 0.58, 0.65])
        }
        box(paint, 4, 0.085, 0.075, 0, 0.58, 0.65)
        for (let i = -6; i <= 6; i++) rod(orange, 0.034, [0.31 * i, 0.62, 0.65], [0.31 * i, 0.48, 0.65])
      } else if (tool === 'fertilizer') {
        for (const d of [-1, 1]) {
          part(new T.CylinderGeometry(0.88, 0.27, 0.91, 4, 1, false, Math.PI / 4), paint, 0.65 * d, 1.18, 0)
          box(ivory, 1.27, 0.11, 1.27, 0.65 * d, 1.63, 0)
          rod(steel, 0.34, [0.65 * d, 0.48, 0], [0.65 * d, 0.73, 0])
          rod(iron, 0.54, [0.65 * d, 0.4, 0], [0.65 * d, 0.49, 0])
        }
      } else if (tool === 'picker') {
        box(paint, 3.54, 0.11, 0.96, 0, 0.38, 0.54)
        box(paint, 3.54, 0.76, 0.09, 0, 0.67, 1.03)
        for (const d of [-1, 1]) box(paint, 0.08, 0.78, 0.95, 1.73 * d, 0.67, 0.54)
        for (let i = -13; i <= 13; i++) rod(iron, 0.029, [0.129 * i, 0.035, -0.6], [0.129 * i, 0.39, 0.45])
        for (let i = 0; i < 3; i++) box(steel, 3.46, 0.032, 0.04, 0, 0.46 + 0.22 * i, 1.08)
      }
      for (const d of [-1, 1]) rod(iron, 0.048, [1.62 * d, 0.73, 0], [1.82 * d, 0.29, 0])
    })
    for (const d of [-1, 1]) {
      const gauge = batch(implement, ({ rod, box }) => {
        rod(rubber, 0.285, [-0.105, 0, 0], [0.105, 0, 0], 18)
        rod(steel, 0.16, [-0.12, 0, 0], [0.12, 0, 0], 14)
        rod(paint, 0.102, [-0.13, 0, 0], [0.13, 0, 0], 14)
        box(steel, 0.29, 0.036, 0.036, 0, 0.071, 0)
      })
      gauge.position.set(1.82 * d, 0.285, 0)
      steps.push((dt, v) => {
        if (v.down) gauge.rotation.x -= (v.speed * dt) / 0.285
      })
    }
    if (tool === 'cultivator' || drillTool) {
      const roller = batch(implement, ({ part, rod }) => {
        rod(iron, 0.041, [-1.88, 0, 0], [1.88, 0, 0])
        if (drillTool) {
          for (let i = -4; i <= 4; i++) {
            const x = i * 0.428
            rod(rubber, 0.174, [x - 0.075, 0, 0], [x + 0.075, 0, 0], 14)
            rod(steel, 0.1, [x - 0.08, 0, 0], [x + 0.08, 0, 0], 12)
          }
        } else {
          for (let i = 0; i < 8; i++) {
            const x = 0.21 * Math.cos((i * Math.PI) / 4),
              y = 0.21 * Math.sin((i * Math.PI) / 4)
            rod(iron, 0.023, [-1.87, x, y], [1.87, x, y], 6)
          }
          for (let i = -3; i <= 3; i++)
            rod(paint, 0.226, [i * 0.61 - 0.021, 0, 0], [i * 0.61 + 0.021, 0, 0], 16)
        }
      })
      const radius = drillTool ? 0.174 : 0.233
      roller.position.set(0, radius, drillTool ? 0.41 : 0.91)
      steps.push((dt, v) => {
        if (v.down) roller.rotation.x -= (v.speed * dt) / radius
      })
    }
  }
  if (kind === 'combine' || (kind === 'tractor' && tool && tool !== 'none')) {
    const spraying = tool === 'sprayer',
      granular = tool === 'fertilizer'
    const geo = new T.BufferGeometry()
    const pts = new T.BufferAttribute(new Float32Array(156 * 3), 3).setUsage(T.DynamicDrawUsage)
    geo.setAttribute('position', pts)
    const mat = new T.PointsMaterial({
      map: softDisc,
      color: spraying ? 0xdffaff : granular ? 0xfff6dc : kind === 'combine' ? 0xf8dd84 : 0xb18a62,
      transparent: true,
      depthWrite: false,
      size: spraying ? 0.19 : granular ? 0.066 : 0.65,
    })
    geometries.add(geo)
    materials.add(mat)
    const dust = new T.Points(geo, mat)
    dust.frustumCulled = false
    root.add(dust)
    let time = 0
    steps.push((dt, v) => {
      const speed = Math.abs(v.speed)
      dust.visible = v.down && speed > 0.12
      if (!dust.visible) return
      time += dt
      mat.opacity = Math.min(1, speed / 2) * (granular ? 1 : spraying ? 0.62 : 0.28)
      for (let i = 0; i < pts.count; i++) {
        const f = (i / pts.count + time * (spraying || granular ? 1.9 : 0.95)) % 1
        const jitter = Math.sin(187 * i)
        if (spraying)
          pts.setXYZ(i, ((i % 13) - 6) * 0.31 + 0.12 * f * jitter, 0.46 * (1 - f), 4.65 + 0.09 * f)
        else if (granular)
          pts.setXYZ(i, (i % 2 ? -0.65 : 0.65) + f * 1.29 * jitter, 0.43 * (1 - f * f), 4 + 0.91 * f)
        else
          pts.setXYZ(
            i,
            1.86 * jitter,
            0.08 + f * (0.39 + 0.22 * Math.cos(331 * i)),
            (kind === 'combine' ? 5.25 : 4.23) + f * v.speed * 0.46,
          )
      }
      pts.needsUpdate = true
    })
  }
  return {
    root,
    cab,
    update(dt, v, fleet) {
      for (const step of steps) step(dt, v, fleet)
    },
    dispose() {
      root.removeFromParent()
      texture.dispose()
      for (const material of materials) material.dispose()
      for (const geometry of geometries) geometry.dispose()
    },
  }
}
