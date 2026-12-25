import * as T from 'three'
import { makeWorld } from './world.js'
import { makeField } from './field.js'
import { loadVehicles, makeVehicle } from './vehicles.js'
import { MODELS } from '../shared.js'

export async function createScene() {
  const small = matchMedia('(pointer:coarse)').matches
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
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048)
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
  let ratio = Math.min(devicePixelRatio, small ? 1 : 1.25),
    acc = 0,
    frames = 0
  function resize() {
    renderer.setPixelRatio(ratio)
    renderer.setSize(innerWidth, innerHeight, false)
  }
  window.addEventListener('resize', resize)
  resize()
  function render(s, players, dt, wallTime) {
    if (canvas.hidden) {
      canvas.hidden = false
      resize()
    }
    renderer.info.reset()
    world.update(dt, s)
    const locals = players.map((p) => p.vehicle)
    field(s, locals)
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
      tool.visible = bays.length > 0 && !equipment.some((v) => v.tool === id)
      if (tool.visible) tool.position.set(bays.shift(), 0.06, -58)
    }
    const a = locals[0],
      b = locals.at(-1)
    const radius = 22 + Math.hypot(a.x - b.x, a.z - b.z) * 0.52
    Object.assign(sun.shadow.camera, { left: -radius, right: radius, bottom: -radius, top: radius })
    sun.shadow.camera.updateProjectionMatrix()
    sun.target.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2)
    sun.position.copy(sun.target.position).add(tmp.set(-60, 75, 35))
    renderer.shadowMap.needsUpdate = true
    renderer.setScissorTest(true)
    const w = innerWidth / players.length,
      h = innerHeight
    players.forEach((p, i) => {
      const v = p.vehicle,
        { root, cab } = fleet.get(v.id),
        cam = cameras[i]
      const long = v.model === 'semi' || v.model === 'wagon'
      const zoom = Math.min(1.65, Math.max(1, 1.06 / (w / h)))
      cam.aspect = w / h
      cam.fov = p.camera === 2 ? 76 : p.camera === 1 ? 53 : 54
      cam.updateProjectionMatrix()
      if (p.camera === 2) {
        cam.position.copy(cab).applyQuaternion(root.quaternion).add(root.position)
        cam.rotation.set(-0.25, root.rotation.y, 0, 'YXZ')
      } else {
        const high = p.camera === 1
        const z = high ? 15 : long ? 18 : v.model === 'combine' ? 12 : 10
        cam.position
          .set(0, (high ? 25 : long ? 7 : 4.6) * zoom, z * zoom)
          .applyQuaternion(root.quaternion)
          .add(root.position)
        goal
          .set(0, high ? 0 : 1.36, high ? 0 : long ? 1 : -0.7)
          .applyQuaternion(root.quaternion)
          .add(root.position)
        cam.lookAt(goal)
      }
      renderer.setViewport(i * w, 0, w, h)
      renderer.setScissor(i * w, 0, w, h)
      world.frame?.(cam, v)
      renderer.render(scene, cam)
    })
    if (dt) {
      acc += Math.min(wallTime, 0.25)
      frames++
    }
    if (acc >= 3) {
      if (frames / acc < 32 && ratio > 0.72) {
        ratio = Math.max(0.72, ratio - 0.18)
        resize()
      }
      if (import.meta.env.DEV || location.search.includes('profile'))
        console.info(
          'Render',
          Math.round(frames / acc),
          'fps',
          renderer.info.render.calls,
          'calls',
          renderer.info.render.triangles,
          'triangles',
          ratio,
          'pixel ratio',
        )
      frames = acc = 0
    }
  }
  return { render, hide: () => (canvas.hidden = true) }
}
