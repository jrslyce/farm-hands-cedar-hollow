import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { farmTextureLoader, vehicleLoader } from './vehicles.js'
import { BUILDINGS, FARM_FENCE, GRANARY, HALF, PIT, PIT_RADIUS, TILE_SIZE, reserved } from '../shared.js'

const { sin, cos, PI } = Math
const gray = '#b8b8ad',
  trim = '#f2eadd',
  dark = '#333d40',
  red = '#963224'
const smooth = THREE.MathUtils.smoothstep

// The simulated ground stays perfectly level to the fence. Beyond it, meadow
// gives way to several overlapping ridges. Trees sample the same height map.
function elevation(x, z) {
  const d = Math.max(Math.abs(x), Math.abs(z))
  return (
    smooth(d, 116, 215) * (8 + 4 * sin(x / 33 + z / 37) + 2 * cos(z / 14 - x / 27)) +
    smooth(d, 175, 290) * (14 + 9 * sin(z / 46 - x / 38) + 3 * cos(z / 11 + x / 13) + 2 * sin(x / 5 + z / 3))
  )
}

function terrain(scene, grass, road, rand) {
  for (const tex of [grass, road]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.anisotropy = 2
  }
  const geo = new THREE.PlaneGeometry(840, 840, 120, 120).rotateX(-PI / 2)
  const p = geo.attributes.position
  const palette = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      y = elevation(x, z)
    const distant = smooth(y, 5, 30)
    const v = 0.78 + 0.12 * sin(x / 12 + z / 5) + 0.23 * rand() + 0.12 * cos(x / 9 - z / 17)
    palette.push(v * (1.24 - 0.85 * distant), v * (3.23 - 2.18 * distant), v * (2 + 0.65 * distant))
    p.setY(i, y)
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(palette, 3))
  geo.computeVertexNormals()
  grass.repeat.set(170, 170)
  const ground = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: grass,
      vertexColors: true,
      roughness: 1,
    }),
  )
  ground.receiveShadow = true
  scene.add(ground)

  const laneMat = new THREE.MeshStandardMaterial({ map: road, vertexColors: true, roughness: 1 })
  function lane(x, z, w, d, y, tracks = false) {
    const geom = new THREE.PlaneGeometry(w, d, Math.ceil(w), Math.ceil(d)).rotateX(-PI / 2)
    const pos = geom.attributes.position
    const colors = []
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i),
        v = pos.getZ(i)
      const dist = Math.abs(w > d ? v : u)
      const value = (1.3 + rand() * 0.3) * (tracks && Math.abs(dist - 1) < 0.4 ? 0.76 : 1)
      colors.push(value, value * 1.17, value * 1.47)
      geom.attributes.uv.setXY(i, (u + x) / 4, (v + z) / 4)
      if (Math.abs(u) === w / 2) pos.setX(i, u + rand() * 0.36 - 0.18)
      if (Math.abs(v) === d / 2) pos.setZ(i, v + rand() * 0.36 - 0.18)
    }
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    const mesh = new THREE.Mesh(geom, laneMat)
    mesh.position.set(x, y, z)
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  lane(40, 30, 8, 141, 0.011, true)
  lane(8, -42, 176, 4, 0.014, true)
  lane(-56, -52, 46, 24, 0.018)
  lane(64.5, -54, 55, 28, 0.018)
  lane(66.5, 0, 37, 32, 0.016)
  lane(71, -40, 10, 6, 0.011)
}

// One patch covers the ground immediately around each operator. A single
// instanced draw suffices, and changes to worked ground remove the tufts.
function meadow(scene, rand) {
  const radius = 8
  const vertices = [],
    colors = []
  const base = new THREE.Color('#404524')
  for (let i = 0; i < 6; i++) {
    const x = rand() * 1.44 - 0.72,
      z = rand() * 1.44 - 0.72
    for (let j = 0; j < 7; j++) {
      const a = rand() * PI * 2,
        dx = cos(a),
        dz = sin(a)
      const bx = x + dx * rand() * 0.12,
        bz = z + dz * rand() * 0.12
      const h = 0.095 + rand() * 0.16
      vertices.push(
        bx - 0.02 * dz,
        0,
        bz + 0.02 * dx,
        bx + 0.02 * dz,
        0,
        bz - 0.02 * dx,
        bx + dx * 0.09,
        h,
        bz + dz * 0.09,
      )
      const tip = new THREE.Color(j % 3 ? '#afbb53' : '#b7a455')
      colors.push(...base.toArray(), ...base.toArray(), ...tip.toArray())
    }
    if (i === 0) {
      const petal = new THREE.Color('#ffde70')
      for (let k = 0; k < 4; k++) {
        const a = (k * PI) / 2
        vertices.push(
          x,
          0.19,
          z,
          x + 0.036 * cos(a),
          0.21,
          z + 0.036 * sin(a),
          x - 0.036 * sin(a),
          0.21,
          z + 0.036 * cos(a),
        )
        colors.push(...petal.toArray(), ...petal.toArray(), ...petal.toArray())
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true })
  const plots = new Map(),
    matrix = new THREE.Matrix4(),
    color = new THREE.Color()
  return function show(camera, vehicle, field) {
    if (!field) return
    if (!plots.has(camera)) {
      const mesh = new THREE.InstancedMesh(geometry, material, (radius * 2 + 1) ** 2)
      mesh.frustumCulled = false
      scene.add(mesh)
      plots.set(camera, { mesh })
    }
    for (const [eye, p] of plots) p.mesh.visible = eye === camera
    const patch = plots.get(camera),
      mesh = patch.mesh
    const cx = Math.floor((vehicle.x + HALF) / TILE_SIZE),
      cz = Math.floor((vehicle.z + HALF) / TILE_SIZE)
    if (patch.cx === cx && patch.cz === cz && patch.rows.every((row, i) => row === field[cz + i - radius]))
      return
    patch.cx = cx
    patch.cz = cz
    patch.rows = []
    mesh.count = 0
    for (let row = cz - radius; row <= cz + radius; row++) {
      patch.rows.push(field[row])
      for (let col = cx - radius; col <= cx + radius; col++) {
        if (!['.', 'T'].includes(field[row]?.[col])) continue
        const x = (col + 0.5) * TILE_SIZE - HALF,
          z = (row + 0.5) * TILE_SIZE - HALF
        if (reserved(x, z)) continue
        const seed = sin(x * 45.3 + z * 5.2) * 10459
        const variation = seed - Math.floor(seed)
        const scale = (0.52 + 0.75 * variation) * (1 - smooth(Math.hypot(cx - col, cz - row), 6, radius + 1))
        if (scale < 0.18) continue
        matrix.makeRotationY(seed)
        matrix.elements[5] = scale
        matrix.setPosition(x, 0, z)
        mesh.setMatrixAt(mesh.count, matrix)
        mesh.setColorAt(mesh.count++, color.setScalar(0.58 + variation * 0.67))
      }
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
}

function shelterbelt(scene, textures, rand) {
  // Distant tree impostors are lit renders of full LOD0 models. Calculate
  // orientation on the GPU for each eye so the two views never share yaw.
  const trees = [[], [], []]
  const add = (type, x, z, size) => {
    if (z < -110 && z > -154 && x > -46 && x < 42) return
    if (x < -110 && x > -150 && Math.abs(z - 40) < 20) return
    trees[type].push({ x, z, size })
  }
  for (let edge = 0; edge < 4; edge++) {
    const flip = edge % 2 ? 1 : -1
    for (let i = 0; i < 395; i++) {
      const long = rand() * 520 - 260
      const short = flip * (125 + rand() * 151 + 12 * sin(long / 21))
      const type = Math.floor(rand() * 3)
      add(type, edge < 2 ? long : short, edge < 2 ? short : long, 8 + rand() * 13)
    }
    for (let i = 0; i < 46; i++) {
      const long = rand() * 240 - 120
      const short = flip * (115 + rand() * 17)
      add(0, edge < 2 ? long : short, edge < 2 ? short : long, 2 + rand() * 6)
    }
  }
  for (let i = 0; i < trees.length; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: textures[i],
      alphaTest: 0.35,
      toneMapped: false,
    })
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        vec3 foot = instanceMatrix[3].xyz;
        vec3 right = normalize(vec3(cameraPosition.z-foot.z,0.0,foot.x-cameraPosition.x));
        vec3 world = foot + right * position.x * instanceMatrix[0].x;
        world.y += position.y * instanceMatrix[1].y;
        vec4 mvPosition = viewMatrix * vec4(world,1.);
        gl_Position = projectionMatrix * mvPosition;
      `,
      )
    }
    const plane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)
    const mesh = new THREE.InstancedMesh(plane, mat, trees[i].length)
    trees[i].forEach(({ x, z, size }, index) => {
      const matrix = new THREE.Matrix4().makeScale((0.91 + rand() * 0.24) * size, size, 1)
      matrix.setPosition(x, elevation(x, z) - 0.15, z)
      mesh.setMatrixAt(index, matrix)
      const t = 0.74 + 1.1 * rand()
      mesh.setColorAt(index, new THREE.Color(t * (rand() * 0.45 + 0.89), t, t * 0.83))
    })
    scene.add(mesh)
  }
}

// One draw per material per building, including corrugated siding,
// mullions, roof seams, fences, grates and warning stripes.
function construction(scene, cutaway) {
  let group = scene
  const batches = new Map()
  const transform = new THREE.Object3D()
  function board(x, y, z, w, h, d, color, angle = 0, tilt = 0, material = 'paint') {
    transform.position.set(x, y, z)
    transform.scale.set(w, h, d)
    transform.rotation.set(tilt, 0, angle)
    transform.updateMatrix()
    if (!batches.has(material)) batches.set(material, [])
    batches.get(material).push([transform.matrix.clone(), new THREE.Color(color)])
  }
  function build() {
    const unit = new THREE.BoxGeometry()
    for (const [name, parts] of batches) {
      const steel = name === 'steel'
      const material = new THREE.MeshStandardMaterial({
        roughness: steel ? 0.51 : name === 'glass' ? 0.12 : 0.87,
        metalness: steel ? 0.44 : name === 'glass' ? 0.24 : 0,
      })
      const mesh = new THREE.InstancedMesh(unit, material, parts.length)
      parts.forEach(([matrix, color], i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, color)
      })
      mesh.castShadow = name !== 'fence'
      mesh.receiveShadow = true
      group.add(mesh)
    }
    batches.clear()
  }
  function sign(text, x, y, z, width, bg, rotation = 0) {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 132
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 1024, 132)
    ctx.fillStyle = ctx.strokeStyle = trim
    ctx.lineWidth = 4
    ctx.strokeRect(7, 7, 1010, 118)
    ctx.textAlign = 'center'
    ctx.font = 'bold 80px system-ui,sans-serif'
    ctx.fillText(text, 512, 94, 962)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 2
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(width, (width * 132) / 1024),
      new THREE.MeshStandardMaterial({ map: tex }),
    )
    panel.position.set(x, y, z)
    panel.rotation.y = rotation
    group.add(panel)
  }
  function hall({ x, z, width, depth }, height, color, lettering, open = false) {
    group = new THREE.Group()
    scene.add(group)
    const front = z + depth / 2
    const side = width / 2
    const ridge = height + depth * 0.18
    board(x, 0.015, z, width, 0.08, depth, open ? '#98988e' : gray)
    board(x, height / 2, z - depth / 2, width, height, 0.16, color)
    board(x, height - 0.35, front, width, 0.92, 0.25, color)
    for (let i = -side; i <= side; i += 0.42)
      board(x + i, height / 2, z - depth / 2 - 0.1, 0.06, height, 0.06, color)
    for (const s of [-1, 1]) {
      const end = x + s * side
      board(end, height / 2, z, 0.18, height, depth, color)
      for (let i = -depth / 2; i <= depth / 2; i += 0.42) {
        const rise = (depth / 2 - Math.abs(i)) * 0.36
        board(end, height + rise / 2, z + i, 0.18, rise + 0.04, 0.45, color)
        board(end + s * 0.115, (height + rise) / 2, z + i, 0.06, height + rise, 0.05, color)
      }
      for (const corner of [-1, 1]) board(end, height / 2, z + (corner * depth) / 2, 0.29, height, 0.31, trim)
      const slope = s * Math.atan(0.36)
      const length = (depth / 2) * 1.063 + 0.74
      board(x, (height + ridge) / 2, z + (s * depth) / 4, width + 1, 0.2, length, dark, 0, slope, 'steel')
      for (let i = -side; i <= side; i += 0.85)
        board(
          x + i,
          (height + ridge) / 2 + 0.12,
          z + (s * depth) / 4,
          0.045,
          0.068,
          length,
          '#5c6261',
          0,
          slope,
          'steel',
        )
      board(x, height - 0.13, z + s * (depth / 2 + 0.34), width + 1, 0.22, 0.18, trim)
    }
    board(x, ridge + 0.13, z, width + 1, 0.19, 0.33, gray, 0, 0, 'steel')
    if (open) {
      for (let rib = -side + 0.4; rib < side; rib += 0.38)
        board(x + rib, height / 2, z - depth / 2 + 0.09, 0.06, height, 0.05, '#712519')
      for (let i = -3; i <= 3; i++) {
        board(x + i * 5, height - 1.5, front - 0.12, 0.23, 2.1, 0.23, dark)
        board(x + i * 5 - 1.25, height - 1.85, front - 0.12, 2.86, 0.16, 0.13, dark, -0.5)
        board(x + i * 5 + 1.25, height - 1.85, front - 0.12, 2.86, 0.16, 0.13, dark, 0.5)
      }
      board(x, height - 2.51, front - 0.13, width, 0.18, 0.15, dark)
      for (const level of [0.44, 1.93, 3.44])
        board(x, level, z - depth / 2 + 0.165, width, 0.12, 0.13, '#59312b')
      for (let i = 1; i < 8; i++) {
        const bay = x - side + i * 5
        board(bay, 0.062, z, 0.085, 0.01, 17, '#e6cc74')
        board(bay, height * 0.5, z - depth / 2 + 0.2, 0.23, height, 0.22, dark)
        board(bay, height - 0.12, z, 0.18, 0.24, depth, dark)
        board(bay, height - 0.25, z, 2, 0.08, 0.36, trim)
      }
      for (const s of [-1, 1])
        board(x + s * (side - 1.35), height - 1.72, front, 4, 0.22, 0.23, trim, s * 0.78)
    } else {
      board(x, height / 2 - 0.42, front, width - 0.16, height - 0.8, 0.16, '#829aaa', 0, 0, 'glass')
      for (let i = 1; i < width / 2; i++)
        board(x - side + 2 * i, (height - 1) / 2, front + 0.12, 0.11, height - 0.5, 0.12, trim)
      for (const h of [0.53, 3.45]) board(x, h, front + 0.11, width, 0.14, 0.14, trim)
      board(x, 0.25, front, width, 0.5, 0.39, color)
      board(x, height - 1.32, front + 0.71, width, 0.2, 1.85, dark, 0, 0.08, 'steel')
      board(x, height - 1.4, front + 1.6, width, 0.19, 0.12, trim)
      for (const s of [-1, 1]) board(x + s * 0.24, 1.25, front + 0.24, 0.065, 0.57, 0.14, gray)
      for (const side of [-1, 1]) {
        board(x + side * (width / 2 - 1), 1.94, front + 0.16, 0.38, 3.88, 0.38, color)
        board(x + side * (width / 2 - 1), 0.4, front + 0.16, 0.49, 0.81, 0.49, gray)
        board(x + side * (width / 2 - 1), 2.81, front + 0.39, 0.26, 0.42, 0.16, trim)
        board(x + side * 1.2, 1.62, front + 0.13, 0.13, 3.25, 0.13, dark)
        for (let i = 0; i < 3; i++)
          board(x + side * (2.4 + i * 2), height - 1.52, front + 0.87, 0.94, 0.055, 0.22, trim)
      }
      board(x, 3.17, front + 0.13, 2.52, 0.14, 0.14, dark)
      board(x, 0.075, front + 0.57, 3, 0.14, 1.12, gray)
      if (x === BUILDINGS.supply.x) {
        // Slatted pallets of bagged seed and palletized fertilizer.
        for (let side of [-1, 1]) {
          const center = x + side * 5
          for (let i = -1; i <= 1; i++)
            board(center + i * 0.98, 0.19, front + 0.89, 0.18, 0.25, 1.19, '#7d5a39')
          for (let i = -2; i <= 2; i++)
            board(center, 0.29, front + 0.89 + i * 0.29, 2.17, 0.1, 0.24, '#a68359')
          for (let layer = 0; layer < 5; layer++)
            for (let col = -1; col <= 1; col++) {
              const bx = center + 0.68 * col + (layer % 2) * 0.08
              board(bx, 0.446 + 0.214 * layer, front + 0.9, 0.66, 0.21, 1.12, '#d9cdb6')
              board(bx, 0.446 + 0.214 * layer, front + 1.47, 0.37, 0.13, 0.035, side === 1 ? red : '#315548')
            }
        }
      }
    }
    const signWidth = Math.min(12, width * 0.6)
    board(x, height - 0.59, front + 0.6, signWidth + 0.2, signWidth * 0.13 + 0.16, 0.18, dark)
    sign(lettering, x, height - 0.59, front + 0.699, signWidth, color)
    build()
    if (open) {
      cutaway(group, x, z - depth / 2, width, 0.25, 0, height)
      cutaway(group, x, front, width, 0.4, height - 2.6, height)
      cutaway(group, x, z, width, depth, height - 0.4, ridge)
      for (const side of [-1, 1]) cutaway(group, x + (side * width) / 2, z, 0.25, depth, 0, ridge)
    } else cutaway(group, x, z, width, depth, 0, ridge)
  }

  hall(BUILDINGS.shed, 7.5, red, 'MACHINERY SHED', true)
  hall(BUILDINGS.showroom, 6.4, '#234635', 'TRACTOR SALES')
  hall(BUILDINGS.supply, 5.7, '#9e3b24', 'FARM SUPPLY')
  group = scene
  // The boundary follows the outer edge of the simulation, just past the
  // last workable cells. The fence doubles as a low visual stop indicator.
  for (let side of [-1, 1]) {
    for (const row of [-1, 1]) {
      const fence = (u, y, w, h, d, color) => {
        if (row > 0) board(u, y, side * FARM_FENCE, w, h, d, color, 0, 0, 'fence')
        else board(side * FARM_FENCE, y, u, d, h, w, color, 0, 0, 'fence')
      }
      for (let u = -FARM_FENCE; u < FARM_FENCE; u += 3) fence(u, 0.78, 0.17, 1.56, 0.17, '#7e6549')
      for (let h of [0.53, 1.22]) fence(0, h, 2 * FARM_FENCE, 0.16, 0.08, '#ad9070')
    }
  }
  const { x, z } = PIT
  board(x, 0.022, z, 17.5, 0.06, 2 * PIT_RADIUS, gray)
  board(x, 0.055, z, 6.5, 0.08, 8.5, '#242629')
  for (let n = -4; n <= 4; n += 0.2) board(x, 0.101, z + n, 6.1, 0.05, 0.085, '#868981', 0, 0, 'steel')
  for (let n = -3; n <= 3; n++) board(x + n, 0.108, z, 0.1, 0.05, 8.15, dark, 0, 0, 'steel')
  for (let side of [-1, 1]) {
    board(x + side * 3.6, 0.06, z, 0.6, 0.04, 8.5, '#e7af27')
    for (let i = -4; i <= 4; i += 0.51) board(x + side * 3.6, 0.08, z + i, 0.6, 0.014, 0.25, dark)
    for (let i = 0; i < 3; i++) {
      const end = z + side * (6.4 + i * 0.65)
      board(x, 0.06, end, 0.16, 0.035, 0.45, trim)
    }
  }
  build()
  group = new THREE.Group()
  scene.add(group)
  for (const s of [-1, 1]) board(70.2, 5.4, 4.8 * s, 2, 1.1, 0.16, dark)
  board(69.5, 5.4, 0, 0.24, 1.6, 11, dark)
  sign('GRAIN  •  RECEIVING', 69.37, 5.4, 0, 10.5, '#294e3d', -PI / 2)
  build()
  cutaway(group, 70.2, 0, 2, 11, 4.55, 6.25)
}

// The barn's panels use only solid colors. Flatten those into one vertex
// color stream, so its five original subassemblies share a single draw call.
function barnMesh(model) {
  model.updateMatrixWorld(true)
  const pieces = []
  model.traverse((mesh) => {
    if (!mesh.isMesh) return
    const part = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    part.applyMatrix4(mesh.matrixWorld)
    const color = new Float32Array(part.attributes.position.count * 3)
    for (let i = 0; i < color.length; i += 3) mesh.material.color.toArray(color, i)
    part.setAttribute('color', new THREE.BufferAttribute(color, 3))
    pieces.push(part)
  })
  return new THREE.Mesh(mergeGeometries(pieces), new THREE.MeshStandardMaterial({ vertexColors: true }))
}

export async function makeWorld(scene, renderer) {
  const loader = vehicleLoader(renderer)
  const textures = farmTextureLoader(renderer)
  const [sky, grass, road, maple, spruce, beech, barn, mill, bin, stable] = await Promise.all([
    new THREE.TextureLoader().loadAsync('/world/sky.webp'),
    ...['grass', 'road', 'sugar-maple', 'norway-spruce', 'european-beech'].map(async (name) => {
      const tex = await textures.loadAsync('/world/' + name + '.ktx2')
      tex.colorSpace = THREE.SRGBColorSpace
      return tex
    }),
    ...['barn', 'windmill', 'silos', 'hay-barn'].map(
      async (name) => (await loader.loadAsync('/world/' + name + '.glb')).scene,
    ),
  ])
  sky.colorSpace = THREE.SRGBColorSpace
  sky.mapping = THREE.EquirectangularReflectionMapping
  scene.background = sky
  scene.backgroundIntensity = 1.21
  scene.backgroundRotation.y = -2.04
  if (!scene.environment) {
    scene.environment = sky
    scene.environmentRotation.copy(scene.backgroundRotation)
    scene.environmentIntensity = 0.35
  }
  let seed = 4753
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  terrain(scene, grass, road, rand)
  shelterbelt(scene, [maple, spruce, beech], rand)
  const showGrass = matchMedia('(pointer:coarse)').matches ? null : meadow(scene, rand)
  let field
  // Perform the occlusion test separately for each viewport, especially when
  // driving out of a shed with the chase camera still behind its rear wall.
  const blockers = new Map()
  function cutaway(object, x, z, width, depth, low, high) {
    if (!blockers.has(object)) {
      const surfaces = []
      object.traverse((mesh) => {
        if (!mesh.isMesh) return
        const solid = mesh.material
        const faded = solid.clone()
        faded.transparent = true
        faded.opacity = 0.25
        faded.depthWrite = false
        surfaces.push({ mesh, solid, faded })
      })
      blockers.set(object, { boxes: [], surfaces })
    }
    blockers
      .get(object)
      .boxes
      .push(
        new THREE.Box3(
          new THREE.Vector3(x - width / 2, low, z - depth / 2),
          new THREE.Vector3(x + width / 2, high, z + depth / 2),
        ),
      )
  }
  construction(scene, cutaway)
  function place(obj, x, z, yaw, scale, shadows = false) {
    obj.scale.setScalar(scale)
    obj.position.set(x, elevation(x, z) - 0.04, z)
    obj.rotation.y = yaw
    obj.traverse((mesh) => {
      if (!mesh.isMesh) return
      mesh.receiveShadow = mesh.castShadow = shadows
    })
    scene.add(obj)
  }
  place(barnMesh(barn), -23, -129, 0.26, 2.25)
  place(mill, 17, -132, -0.27, 1.1)
  place(stable, -131, 40, 1.48, 1.25)
  place(bin, GRANARY.x, GRANARY.z, GRANARY.yaw, GRANARY.scale, true)
  for (const { x, z, radius } of GRANARY.bins) cutaway(bin, x, z, 2 * radius, 2 * radius, 0, 13)
  const tower = GRANARY.tower
  cutaway(bin, tower.x, tower.z, tower.width, tower.depth, 0, 17)
  const sails = mill.getObjectByName('sails')
  const sightline = new THREE.Ray(),
    hit = new THREE.Vector3()
  return {
    update(dt, state) {
      field = state?.field
      sails.rotation.z += dt * 0.39
    },
    frame(camera, vehicle) {
      showGrass?.(camera, vehicle, field)
      sightline.origin.copy(camera.position)
      sightline.direction.set(vehicle.x, 1.6, vehicle.z).sub(sightline.origin)
      const limit = sightline.direction.lengthSq()
      sightline.direction.normalize()
      for (const { boxes, surfaces } of blockers.values()) {
        const occluded = boxes.some(
          (box) => sightline.intersectBox(box, hit) && hit.distanceToSquared(sightline.origin) < limit,
        )
        for (const { mesh, solid, faded } of surfaces) mesh.material = occluded ? faded : solid
      }
    },
  }
}
