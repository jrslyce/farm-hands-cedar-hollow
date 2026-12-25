import * as T from 'three'
import { vehicleLoader } from './vehicles.js'
import { HALF, TILE_SIZE } from '../shared.js'

function shoots(green) {
  const points = [],
    colors = []
  let seed = 2722
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 12; j++) {
      const x = (i + 0.5) / 4.5 - 1 + rand() * 0.04,
        z = (j + rand()) / 6 - 1
      for (let side of [-1, 1]) {
        const h = (0.52 + rand() * 0.64) * (green ? 0.33 : 0.13),
          w = green ? 0.029 : 0.012
        const c = new T.Color(green ? '#87b333' : '#e9bc6b').multiplyScalar(0.65 + rand() * 0.52)
        points.push(x - w, 0, z, x + w, 0, z, x + side * h * (green ? 0.34 : 0.24), h, z + rand() * 0.086)
        colors.push(...c.clone().multiplyScalar(0.3).toArray(), ...c.toArray(), ...c.toArray())
      }
    }
  if (!green)
    for (let n = 0; n < 185; n++) {
      const x = rand() * 2 - 1,
        z = rand() * 2 - 1,
        y = 0.027 + rand() * 0.018
      const a = rand() * Math.PI * 2,
        dx = Math.sin(a),
        dz = Math.cos(a)
      points.push(x, y, z, x + dx * 0.23, y + 0.018, z + dz * 0.23, x + dz * 0.02, y, z - dx * 0.02)
      const c = new T.Color('#ddac61').multiplyScalar(0.55 + rand() * 0.6)
      for (let k = 0; k < 3; k++) colors.push(...c.toArray())
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return new T.Mesh(geo, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }))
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
  const loader = vehicleLoader(renderer),
    tex = new T.TextureLoader()
  const [near, far, map, normalMap] = await Promise.all([
    loader.loadAsync('/wheat.glb'),
    loader.loadAsync('/wheat-far.glb'),
    tex.loadAsync('/soil-diff.jpg'),
    tex.loadAsync('/soil-nor_gl.jpg'),
  ])
  map.colorSpace = T.SRGBColorSpace
  for (const t of [map, normalMap]) {
    t.anisotropy = 4
    t.wrapS = t.wrapT = T.RepeatWrapping
  }
  function wheat(glb) {
    const m = glb.scene.getObjectByProperty('isMesh', true)
    m.updateWorldMatrix(true, false)
    const model = m.matrixWorld.clone().premultiply(new T.Matrix4().makeScale(0.5, 1, 0.5))
    m.material.side = T.DoubleSide
    return { geometry: m.geometry, material: m.material, model }
  }
  function ground(ridges) {
    const geo = new T.PlaneGeometry(2, 2, ridges ? 36 : 1, 1).rotateX(-Math.PI / 2)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++)
      pos.setY(i, 0.023 + (ridges ? 0.03 * (1 + Math.cos(pos.getX(i) * Math.PI * 18)) : 0))
    geo.computeVertexNormals()
    return new T.Mesh(
      geo,
      new T.MeshStandardMaterial({ map, normalMap, color: ridges ? '#904e31' : '#ce9760', roughness: 1 }),
    )
  }
  const prototypes = {
    W: wheat(near),
    F: wheat(far),
    D: ground(false),
    C: ground(true),
    G: shoots(true),
    S: shoots(false),
    R: new T.Mesh(
      new T.DodecahedronGeometry(0.49, 0),
      new T.MeshStandardMaterial({ color: 0x817b71, flatShading: true }),
    ),
  }
  const chunks = new Map(),
    signs = [],
    mobile = matchMedia('(pointer:coarse)').matches
  let last = [],
    lastLod = ''
  function refresh(k, field) {
    const ox = (k % 11) * 10,
      oz = Math.floor(k / 11) * 10
    const lists = {}
    function add(type, x, z) {
      const mat = new T.Matrix4().makeTranslation(x, 0, z)
      if (prototypes[type].model) mat.multiply(prototypes[type].model)
      if (type === 'R') mat.multiply(new T.Matrix4().makeRotationY(x * z)).scale(new T.Vector3(1, 0.72, 1.35))
      ;(lists[type] ??= []).push(mat)
    }
    for (let r = oz; r < oz + 10; r++)
      for (let c = ox; c < ox + 10; c++) {
        const type = field[r]?.[c],
          x = c * TILE_SIZE - HALF + 1,
          z = r * TILE_SIZE - HALF + 1
        if (!type || type === '.') continue
        if (type !== 'R') add(type === 'C' || type === 'G' ? 'C' : 'D', x, z)
        if (type !== 'C' && prototypes[type]) add(type, x, z)
        if (type === 'W') add('F', x, z)
      }
    if (!chunks.has(k)) chunks.set(k, { x: ox * 2 - 100, z: oz * 2 - 100, meshes: {} })
    const batch = chunks.get(k).meshes
    for (const [type, p] of Object.entries(prototypes)) {
      const values = lists[type]
      if (!values) {
        if (batch[type]) batch[type].count = 0
        continue
      }
      if (!batch[type]) {
        const mesh = (batch[type] = new T.InstancedMesh(p.geometry, p.material, 100))
        mesh.castShadow = type === 'R'
        mesh.receiveShadow = true
        scene.add(mesh)
      }
      const mesh = batch[type]
      mesh.count = values.length
      values.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
  return (state, players) => {
    const dirty = new Set()
    state.field.forEach((row, r) => {
      if (row === last[r]) return
      for (let c = 0; c < 110; c += 10)
        if (row.slice(c, c + 10) !== last[r]?.slice(c, c + 10)) dirty.add(Math.floor(r / 10) * 11 + c / 10)
      last[r] = row
    })
    for (const k of dirty) refresh(k, state.field)
    const lod = players.map((v) => Math.round(v.x / 4) + '/' + Math.round(v.z / 4)).join()
    if (lod !== lastLod || dirty.size) {
      lastLod = lod
      for (const { x, z, meshes: m } of chunks.values()) {
        const d = Math.min(...players.map((v) => Math.hypot(v.x - x, v.z - z)))
        if (m.W) {
          m.W.visible = d < (mobile ? 13 : 19)
          m.F.visible = !m.W.visible
        }
        if (m.S) m.S.visible = d < 115
      }
    }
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
}
