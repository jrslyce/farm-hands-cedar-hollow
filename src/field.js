import * as T from 'three'
import { farmTextureLoader, vehicleLoader } from './vehicles.js'
import { HALF, TILE_SIZE } from '../shared.js'

function shoots(green, distant = false) {
  const points = [],
    colors = []
  let seed = 2722
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const rows = distant ? 5 : 9
  const spacing = distant ? 6 : green ? 12 : 10
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < spacing; j++) {
      const x = ((i + 0.5) * 2) / rows - 1 + rand() * 0.04,
        z = ((j + rand()) * 2) / spacing - 1
      for (let side of [-1, 1]) {
        const h = (0.52 + rand() * 0.64) * (green ? 0.33 : 0.13),
          w = green ? 0.029 : 0.012
        const c = new T.Color(green ? '#87b333' : '#e9bc6b').multiplyScalar(0.65 + rand() * 0.52)
        points.push(x - w, 0, z, x + w, 0, z, x + side * h * (green ? 0.34 : 0.24), h, z + rand() * 0.086)
        colors.push(...c.clone().multiplyScalar(0.3).toArray(), ...c.toArray(), ...c.toArray())
      }
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return new T.Mesh(geo, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }))
}

function corn(mature, distant = false) {
  const positions = [], colors = []
  const triangle = (a, b, c, tint) => {
    positions.push(...a, ...b, ...c)
    const rgb = new T.Color(tint).toArray()
    colors.push(...rgb, ...rgb, ...rgb)
  }
  const plantCount = distant ? 4 : 8
  for (let i = 0; i < plantCount; i++) {
    const x = (i % 2 ? .5 : -.5) + Math.sin(i * 13) * .066
    const z = -1 + (Math.floor(i / 2) + .5) / (plantCount / 2) * 2
    const h = (mature ? 2.02 : .47) * (1 + .11 * Math.sin(i * 38))
    for (const side of [-1, 1]) {
      const xAxis = side === 1 ? 1 : 0, zAxis = 1 - xAxis
      const bl = [x - xAxis * .032, 0, z - zAxis * .032]
      const br = [x + xAxis * .032, 0, z + zAxis * .032]
      const tl = [x - xAxis * .015, h, z - zAxis * .015]
      const tr = [x + xAxis * .015, h, z + zAxis * .015]
      triangle(bl, br, tl, '#72963b')
      triangle(br, tr, tl, '#a4ab55')
    }
    for (let layer = 0; layer < (mature ? (distant ? 3 : 5) : 3); layer++) {
      const angle = layer * 2.38 + i * .94
      const s = Math.sin(angle), c = Math.cos(angle), y = h * (.25 + layer * .125)
      const length = (mature ? .55 : .33) * (1 - layer * .064)
      const from = [x, y, z], tip = [x + s * length, y + h * .085, z + c * length]
      const mid = [x+s*length*.47, y+h*.15, z+c*length*.47]
      for (const side of [-1,1]) {
        const edge = [mid[0]+side*c*.076,mid[1]-.033,mid[2]-side*s*.076]
        triangle(from, edge, mid, side > 0 ? '#527c30' : '#83a441')
        triangle(edge, tip, mid, mature ? '#849848' : '#70a736')
      }
    }
    if (mature) {
      triangle([x-.035,h*.96,z], [x+.035,h*.96,z], [x+.095,h+.14,z+.024], '#d7b771')
      triangle([x,h*.57,z], [x+.11,h*.64,z+.023], [x+.069,h*.77,z+.031], '#e0b34d')
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  return new T.Mesh(geo,new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}))
}
function marker(text) {
  const g = new T.Group(),
    c = document.createElement('canvas')
  c.width = 640
  c.height = 142
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#254035'
  ctx.fillRect(0, 0, 640, 142)
  ctx.strokeStyle = ctx.fillStyle = '#fff2c3'
  ctx.lineWidth = 5
  ctx.strokeRect(8, 8, 624, 126)
  ctx.font = 'bold 68px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(text, 320, 94, 580)
  const texture = new T.CanvasTexture(c)
  texture.colorSpace = T.SRGBColorSpace
  const panel = new T.Mesh(new T.BoxGeometry(3, 0.68, 0.09), new T.MeshStandardMaterial({ map: texture }))
  panel.position.y = 1.6
  const post = new T.Mesh(
    new T.BoxGeometry(0.14, 1.5, 0.14),
    new T.MeshStandardMaterial({ color: '#725033' }),
  )
  post.position.y = 0.75
  g.add(panel, post)
  return g
}
export async function makeField(scene, renderer) {
  const loader = vehicleLoader(renderer)
  const tex = farmTextureLoader(renderer)
  const [near, far, map, normalMap, straw] = await Promise.all([
    loader.loadAsync('/wheat.glb'),
    loader.loadAsync('/wheat-far.glb'),
    tex.loadAsync('/soil.ktx2'),
    tex.loadAsync('/soil-normal.ktx2'),
    tex.loadAsync('/stubble.ktx2'),
  ])
  map.colorSpace = straw.colorSpace = T.SRGBColorSpace
  for (const t of [map, normalMap, straw]) {
    t.anisotropy = 2
    t.wrapS = t.wrapT = T.RepeatWrapping
  }
  function wheat(glb) {
    const m = glb.scene.getObjectByProperty('isMesh', true)
    m.updateWorldMatrix(true, false)
    const model = m.matrixWorld.clone().premultiply(new T.Matrix4().makeScale(0.5, 1, 0.5))
    m.material.side = T.DoubleSide
    return { geometry: m.geometry, material: m.material, model }
  }
  function ground(ridges, stubble = false) {
    const geo = new T.PlaneGeometry(2, 2, ridges ? 36 : 1, 1).rotateX(-Math.PI / 2)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++)
      pos.setY(i, 0.023 + (ridges ? 0.03 * (1 + Math.cos(pos.getX(i) * Math.PI * 18)) : 0))
    geo.computeVertexNormals()
    return new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        map: stubble ? straw : map,
        normalMap: ridges ? normalMap : null,
        color: ridges ? '#904e31' : '#ce9760',
        roughness: 1,
      }),
    )
  }
  const turf = (color) => {
    const geometry = new T.PlaneGeometry(TILE_SIZE, TILE_SIZE).rotateX(-Math.PI / 2).translate(0,.034,0)
    return new T.Mesh(geometry, new T.MeshStandardMaterial({ color, roughness: 1, transparent: true, opacity: 0.38, depthWrite: false }))
  }
  const prototypes = {
    W: wheat(near),
    F: wheat(far),
    D: ground(false),
    H: ground(false, true),
    C: ground(true),
    G: shoots(true),
    L: shoots(true, true),
    N: corn(false),
    K: corn(true),
    J: corn(true, true),
    g: turf('#6e8f47'),
    T: turf('#5f8639'),
    M: turf('#779a48'),
    S: shoots(false),
    B: shoots(false, true),
    R: new T.Mesh(
      new T.DodecahedronGeometry(0.49, 0),
      new T.MeshStandardMaterial({ color: 0x817b71, flatShading: true }),
    ),
  }
  const chunks = new Map()
  const signs = []
  const lastRows = []
  const dirty = new Set()
  const transform = new T.Matrix4()
  const rockScale = new T.Vector3(1, 0.72, 1.35)
  const mobile = matchMedia('(pointer:coarse)').matches
  function refresh(k, field) {
    const ox = (k % 11) * 10,
      oz = Math.floor(k / 11) * 10
    if (!chunks.has(k)) chunks.set(k, { x: ox * 2 - 100, z: oz * 2 - 100, meshes: {} })
    const batch = chunks.get(k).meshes
    for (const mesh of Object.values(batch)) mesh.count = 0
    function add(type, x, z) {
      if (!batch[type]) {
        const { geometry, material } = prototypes[type]
        const mesh = new T.InstancedMesh(geometry, material, 100)
        mesh.count = 0
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        mesh.castShadow = type === 'R'
        mesh.receiveShadow = true
        scene.add(mesh)
        batch[type] = mesh
      }
      if (type === 'R')
        transform
          .makeRotationY(x * z)
          .scale(rockScale)
          .setPosition(x, 0, z)
      else {
        transform.makeTranslation(x, 0, z)
        if (prototypes[type].model) transform.multiply(prototypes[type].model)
      }
      const mesh = batch[type]
      mesh.setMatrixAt(mesh.count++, transform)
    }
    for (let r = oz; r < oz + 10; r++)
      for (let c = ox; c < ox + 10; c++) {
        const type = field[r]?.[c],
          x = c * TILE_SIZE - HALF + 1,
          z = r * TILE_SIZE - HALF + 1
        if (!type || type === '.') continue
        if (!'RTM'.includes(type)) add(type === 'S' ? 'H' : 'CGN'.includes(type) ? 'C' : 'D', x, z)
        if (type !== 'C' && prototypes[type]) add(type, x, z)
        if (type === 'W') add('F', x, z)
        if (type === 'K') add('J', x, z)
        if (type === 'G') add('L', x, z)
        if (type === 'S') add('B', x, z)
      }
    for (const mesh of Object.values(batch)) {
      mesh.visible = mesh.count > 0
      if (!mesh.count) continue
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
  function update(state) {
    dirty.clear()
    state.field.forEach((row, r) => {
      if (row === lastRows[r]) return
      for (let c = 0; c < 110; c += 10)
        if (row.slice(c, c + 10) !== lastRows[r]?.slice(c, c + 10))
          dirty.add(Math.floor(r / 10) * 11 + c / 10)
      lastRows[r] = row
    })
    for (const k of dirty) refresh(k, state.field)
    state.signs.forEach(({ x, z, text }, i) => {
      if (signs[i]?.text === text && signs[i].obj.position.x === x && signs[i].obj.position.z === z) return
      if (signs[i]) {
        scene.remove(signs[i].obj)
        signs[i].obj.children.forEach((m) => {
          m.geometry.dispose()
          m.material.map?.dispose()
          m.material.dispose()
        })
      }
      const obj = marker(text)
      obj.position.set(x, 0, z)
      scene.add(obj)
      signs[i] = { obj, text }
    })
  }
  function frame(camera, vehicle, highView) {
    const detailedWheat = highView ? 0 : mobile ? 12 : 16
    for (const { x, z, meshes: m } of chunks.values()) {
      const distance = Math.min(
        Math.hypot(x - vehicle.x, z - vehicle.z),
        Math.hypot(x - camera.position.x, z - camera.position.z),
      )
      if (m.W) {
        m.W.visible = m.W.count > 0 && distance < detailedWheat
        m.F.visible = m.F.count > 0 && !m.W.visible
      }
      if (m.K) {
        m.K.visible = m.K.count > 0 && distance < (highView ? 0 : mobile ? 13 : 22)
        m.J.visible = m.J.count > 0 && !m.K.visible
      }
      if (m.S) {
        m.S.visible = m.S.count > 0 && !highView && distance < 21
        m.B.visible = m.B.count > 0 && !m.S.visible
      }
      if (m.G) {
        m.G.visible = m.G.count > 0 && !highView && distance < 21
        m.L.visible = m.L.count > 0 && !m.G.visible
      }
    }
  }
  return { update, frame }
}
