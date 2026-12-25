import * as T from 'three'
import { makeWorld } from './world.js'
import { makeField } from './field.js'
import { loadVehicles, makeVehicle } from './vehicles.js'
import { MODELS } from '../shared.js'

export async function createScene() {
  const small = matchMedia('(pointer:coarse)').matches
  const profile = import.meta.env.DEV || new URLSearchParams(location.search).has('profile')
  const renderer = new T.WebGLRenderer({ antialias: !small, powerPreference: 'high-performance' })
  const canvas = renderer.domElement
  document.body.prepend(canvas)
  canvas.hidden = true
  renderer.toneMapping = T.NeutralToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.info.autoReset = false
  const scene = new T.Scene()
  scene.fog = new T.Fog(0xd3e0e4, 75, 370)
  const sun = new T.DirectionalLight(0xffedcb, 2.5)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(small ? 1024 : 1536)
  sun.shadow.normalBias = 0.04
  sun.shadow.bias = -0.0003
  Object.assign(sun.shadow.camera, { near: 0.5, far: 220 })
  scene.add(new T.HemisphereLight(0xe1f2ff, 0xe5b880, 1.6), sun, sun.target)
  const [world, field] = await Promise.all([
    makeWorld(scene, renderer),
    makeField(scene, renderer),
    loadVehicles(renderer),
  ])
  const cameras = [0, 1].map(() => new T.PerspectiveCamera(55, 1, 0.055, 600))
  const fleet = new Map(),
    storage = new Map()
  const tmp = new T.Vector3(),
    goal = new T.Vector3()
  let seats = 1
  let resolutionScale = 1
  let acc = 0
  let frames = 0
  let slowFrames = 0
  let shadowMovingUntil = -Infinity
  let lastShadowPass = -Infinity
  let lastShadowKey = ''
  function pixels() {
    const budget = seats === 2 ? 1_600_000 : 2_050_000
    return Math.min(window.devicePixelRatio, small ? 1 : 1.25, Math.sqrt(budget / (innerWidth * innerHeight)))
  }
  function resize() {
    renderer.setPixelRatio(pixels() * resolutionScale)
    renderer.setSize(innerWidth, innerHeight, false)
  }
  window.addEventListener('resize', resize)
  resize()
  function render(s, players, dt, wallTime) {
    if (canvas.hidden || seats !== players.length) {
      canvas.hidden = false
      seats = players.length
      acc = frames = slowFrames = 0
      resolutionScale = 1
      lastShadowKey = ''
      resize()
    }
    renderer.info.reset()
    world.update(dt, s)
    field.update(s)
    let shadowKey = ''
    for (const [id, mesh] of fleet)
      if (!s.vehicles.has(id) || s.vehicles.get(id).tool !== mesh.tool) {
        mesh.dispose()
        fleet.delete(id)
      }
    for (const [id, v] of s.vehicles) {
      let mesh = fleet.get(id)
      if (!mesh) {
        const m = MODELS[v.model]
        mesh = makeVehicle(m.kind, m.color, v.tool, v.model)
        mesh.tool = v.tool
        fleet.set(id, mesh)
        scene.add(mesh.root)
        mesh.root.position.set(v.x, 0, v.z)
        mesh.root.rotation.y = v.yaw
      }
      const obj = mesh.root
      const blend =
        Math.hypot(obj.position.x - v.x, obj.position.z - v.z) > 4 || !dt ? 1 : 1 - Math.exp(-18 * dt)
      obj.position.lerp(tmp.set(v.x, 0, v.z), blend)
      obj.rotation.y += (v.yaw - obj.rotation.y) * blend
      mesh.update(dt, v, s.vehicles)
      // A stationary silhouette does not need another depth pass.
      shadowKey += `${id}:${v.tool}:${v.down}:${v.dump}:${v.transfer}:${Math.round(obj.position.x * 20)},${Math.round(obj.position.z * 20)},${Math.round(obj.rotation.y * 60)}|`
    }
    // Use real implement meshes in the back of free shed bays.
    const equipment = [...s.vehicles.values()]
    for (const [id, stored] of storage)
      if (!s.tools.has(id)) {
        stored.tool.removeFromParent()
        stored.mesh.dispose()
        storage.delete(id)
      }
    const bays = Array.from({ length: 8 }, (_, i) => -73.5 + i * 5).filter(
      (x) => !equipment.some((v) => Math.abs(v.x - x) < 3 && Math.abs(v.z + 56) < 12),
    )
    for (const id of s.tools.keys()) {
      if (!storage.has(id)) {
        const mesh = makeVehicle('tractor', MODELS.cedar.color, id, 'cedar')
        const tool = mesh.root.getObjectByName('storedTool')
        scene.add(tool)
        tool.rotation.y = Math.PI
        storage.set(id, { mesh, tool })
      }
      const { tool } = storage.get(id)
      tool.visible = bays.length > 0 && !equipment.some((v) => v.tool === id || (id === 'drill' && v.tool === 'grassDrill'))
      if (tool.visible) tool.position.set(bays.shift(), 0.06, -58)
    }
    const a = players[0].vehicle
    const b = players.at(-1).vehicle
    shadowKey += players.map((p) => `${p.vehicle.id}:${p.camera}`).join(',')
    const now = performance.now()
    // Leave the last depth pass in use across both views. Refresh while working
    // and let the final tool movement settle after stopping.
    if (shadowKey !== lastShadowKey) {
      lastShadowKey = shadowKey
      shadowMovingUntil = now + 650
    }
    if (now < shadowMovingUntil && now - lastShadowPass >= 32) {
      lastShadowPass = now
      const radius = 22 + Math.hypot(a.x - b.x, a.z - b.z) * 0.52
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, bottom: -radius, top: radius })
      sun.shadow.camera.updateProjectionMatrix()
      sun.target.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2)
      sun.position.copy(sun.target.position).add(tmp.set(-60, 75, 35))
      renderer.shadowMap.needsUpdate = true
    }
    renderer.setScissorTest(true)
    const w = innerWidth / players.length,
      h = innerHeight
    players.forEach((p, i) => {
      const v = p.vehicle,
        { root, cab } = fleet.get(v.id),
        cam = cameras[i]
      const long = v.model === 'semi' || v.model === 'wagon'
      const kind = MODELS[v.model].kind
      const zoom = Math.min(1.65, Math.max(1, 1.06 / (w / h)))
      cam.aspect = w / h
      cam.fov = p.camera === 2 ? 76 : p.camera === 1 ? 53 : 54
      cam.updateProjectionMatrix()
      if (p.camera === 2) {
        cam.position.copy(cab).applyQuaternion(root.quaternion).add(root.position)
        cam.rotation.set(-0.25, root.rotation.y, 0, 'YXZ')
      } else {
        const high = p.camera === 1
        const z = high ? 15 : long ? 18 : kind === 'combine' ? 12 : kind === 'mower' ? 6.3 : 10
        const y = high ? 25 : kind === 'drone' ? 10 : long ? 7 : kind === 'mower' ? 3.25 : 4.6
        cam.position
          .set(0, y * zoom, z * zoom)
          .applyQuaternion(root.quaternion)
          .add(root.position)
        goal
          .set(0, high ? 0 : kind === 'drone' ? 2.9 : 1.36, high ? 0 : long ? 1 : -0.7)
          .applyQuaternion(root.quaternion)
          .add(root.position)
        cam.lookAt(goal)
      }
      renderer.setViewport(i * w, 0, w, h)
      renderer.setScissor(i * w, 0, w, h)
      world.frame?.(cam, v)
      field.frame(cam, v, p.camera === 1)
      renderer.render(scene, cam)
    })
    if (dt && wallTime < 0.5) {
      acc += wallTime
      frames++
      if (wallTime > 0.024) slowFrames++
    }
    if (acc >= 2) {
      if (slowFrames / frames > 0.16 && resolutionScale > 0.7) {
        resolutionScale = Math.max(0.7, resolutionScale * 0.88)
        resize()
      }
      if (profile)
        console.info(
          'Render',
          Math.round(frames / acc),
          'fps',
          renderer.info.render.calls,
          'calls',
          renderer.info.render.triangles,
          'triangles',
          renderer.getPixelRatio().toFixed(2),
          'pixel ratio',
          renderer.info.memory.textures,
          'textures',
        )
      frames = acc = slowFrames = 0
    }
  }
  return { render, hide: () => (canvas.hidden = true) }
}
