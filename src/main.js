import './styles.css'
import './hud.css'
import { ColyseusSDK, ErrorCode } from '@colyseus/sdk'
import {
  $,
  icon,
  icons,
  dialog,
  modal,
  guide,
  pauseMenu,
  farmMenu,
  createMap,
  hud,
  updateHud,
  usd,
} from './ui.js'
import { sound, audible, click, motors } from './audio.js'
import { createEquipmentNavigation, createMenuNavigation, menuDirection } from './menu-navigation.js'
import {
  assignGamepads,
  buttonDown,
  buttonValue,
  controllerName,
  isSwitchPro,
  readGamepads,
} from './gamepads.js'

const map = createMap(),
  keys = new Set(),
  previous = new Map()
let players = [],
  scene,
  loading = false,
  paused = false,
  activeFarmCode = '',
  controllersSwapped = false,
  stamp = 0,
  uiTime = 0,
  ready = false
const title = $('#title'),
  screens = $('#screens'),
  utilities = $('#utilities'),
  status = $('#status'),
  farmCode = $('#farm-code')
const farmHost = import.meta.env.VITE_FARM_HOST || location.origin
function showFarmCode() {
  farmCode.parentElement.hidden = false
  $('#solo-label').textContent = 'Join shared farm'
}
const joinSettings = fetch(new URL('/api/join-settings', farmHost), { cache: 'no-store' })
  .then((response) => (response.ok ? response.json() : null))
  .then((settings) => {
    if (settings?.requiresCode) showFarmCode()
  })
  .catch(() => {})
farmCode.addEventListener('input', () => farmCode.removeAttribute('aria-invalid'))
const menu = createMenuNavigation(title, utilities, dialog)
function showSound() {
  utilities.querySelector('[data-action=sound]').innerHTML = icon(audible() ? 'volume-2' : 'volume-x')
  icons()
}
showSound()
function announce(p, text) {
  if (p.page) {
    p.equipment.querySelector('.equipment-message').textContent = text
    return
  }
  if (dialog.open) {
    $('#message').textContent = text
    return
  }
  if (!p.div) return
  const el = p.div.querySelector('.notice')
  el.textContent = text
  clearTimeout(p.timer)
  p.timer = setTimeout(() => (el.textContent = ''), 3300)
}
const vehicle = (p, state = p.room.state) =>
  Array.from(state?.vehicles?.values() || []).find((v) => v.driver === p.room.sessionId)
async function enter(count) {
  if (loading || players.length) return
  loading = true
  status.textContent = 'Loading Cedar Hollow…'
  for (const el of title.querySelectorAll('button')) el.disabled = true
  try {
    await joinSettings
    const code = farmCode.value.trim().toLowerCase()
    if (!farmCode.parentElement.hidden && !code) {
      status.textContent = 'Enter the shared farm code to play.'
      farmCode.focus()
      return
    }
    if (!scene) scene = await (await import('./scene.js')).createScene()
    status.textContent = 'Connecting to the farm…'
    for (let i = 0; i < count; i++) {
      const room = await new ColyseusSDK(farmHost).join('farm', { code })
      const p = { room, camera: 0, touch: new Set(), pad: null, page: null, index: i }
      players.push(p)
      room.onMessage('notice', (msg) => announce(p, msg))
      room.onLeave(() => {
        if (players.includes(p)) exit('Connection lost. Join again to continue.')
      })
    }
    const start = performance.now()
    while (players.length === count && players.some((p) => !vehicle(p))) {
      if (performance.now() - start > 8000) throw Error('Farm state timeout')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    if (players.length !== count) return
    for (const [index, p] of players.entries()) {
      p.div = hud(index)
      p.vehicle = vehicle(p)
      p.equipment = p.div.querySelector('.equipment-panel')
      p.equipmentNav = createEquipmentNavigation(p.equipment)
    }
    screens.classList.toggle('split', count === 2)
    icons()
    screens.hidden = false
    utilities.hidden = title.hidden = true
    status.textContent = ''
    paused = false
    controllersSwapped = false
    activeFarmCode = farmCode.parentElement.hidden ? '' : code
    ready = true
    uiTime = 0
    if (count === 2 && !readGamepads().length && !matchMedia('(pointer:coarse)').matches)
      announce(players[1], 'Press a button on a controller to join P2')
  } catch (err) {
    if (err?.code === ErrorCode.AUTH_FAILED) {
      exit('Incorrect farm code. Try again.')
      showFarmCode()
      farmCode.setAttribute('aria-invalid', 'true')
      farmCode.focus()
      return
    }
    console.error(err)
    exit(
      /full|available|matchmak|locked|no rooms/i.test(err.message)
        ? 'Not enough seats open. Cedar Hollow holds two players.'
        : 'Unable to load the farm. Check the game host and WebGL 2.',
    )
  } finally {
    loading = false
    for (const el of title.querySelectorAll('button')) el.disabled = false
    menu.refresh()
  }
}
function exit(msg = '') {
  const old = players
  players = []
  ready = false
  activeFarmCode = ''
  keys.clear()
  motors([], true)
  for (const p of old) {
    clearTimeout(p.timer)
    p.room.leave()
  }
  dialog.close()
  paused = false
  scene?.hide()
  title.hidden = utilities.hidden = false
  screens.hidden = true
  screens.replaceChildren()
  status.textContent = msg
  showSound()
  menu.refresh()
}
function send(p, type, id, extra = {}) {
  p?.room.send('act', { type, id, ...extra })
}
function equipmentRevision(p, state) {
  const v = p.vehicle
  const parts = [state.money, v.id, v.tool]
  if (p.page === 'Supplies') parts.push(state.seed, state.cornSeed, state.grassSeed, state.spray, state.fertilizer)
  if (p.page === 'Implements') parts.push(state.tools.size)
  if (p.page === 'Shed') {
    for (const other of state.vehicles.values()) {
      parts.push(other.id, other.driver, other.tool, other.grain, other.corn)
      if (v.grain && !v.transfer) parts.push(Math.hypot(v.x - other.x, v.z - other.z) <= 12)
    }
  }
  return parts.join('|')
}
function refreshEquipment(p, state, action, scroll = 0, restoreFocus = false) {
  farmMenu(p, state, p.page)
  const content = p.equipment.querySelector('.equipment-content')
  content.scrollTop = scroll
  p.equipmentNav.refresh(action)
  // Only restore DOM focus if this player actually had it before the refresh.
  // Gamepad browsing maintains a separate selection for each panel.
  if (restoreFocus && action) {
    const replacement = [...p.equipment.querySelectorAll('button:enabled')].find(
      (button) => button.dataset.action === action,
    )
    replacement?.focus({ preventScroll: true })
  }
  p.equipmentRevision = equipmentRevision(p, state)
}
function shop(p, tab) {
  if (p.index === 0) keys.clear()
  p.touch.clear()
  p.page = tab
  p.equipment.hidden = false
  p.div.querySelector('[data-action=farm]').setAttribute('aria-expanded', 'true')
  p.equipment.querySelector('.equipment-message').textContent = ''
  refreshEquipment(p, players[0].room.state)
}
function closeEquipment(p) {
  p.page = null
  p.equipment.hidden = true
  p.div.querySelector('[data-action=farm]').setAttribute('aria-expanded', 'false')
}
function showPauseMenu(list = readGamepads(), preferred) {
  const controllers = assignGamepads(list, players.length, controllersSwapped)
  const canSwap = players.length === 2 && list.length >= 2
  pauseMenu(
    canSwap ? controllers.slice(0, 2).map(controllerName) : [],
    controllers[1] && players[1] ? Boolean(players[1].stickThrottle) : null,
    activeFarmCode,
  )
  menu.refresh(preferred)
}
function command(action, index = 0) {
  const [type, id] = action.split(':')
  const p = players[index]
  switch (type) {
    case 'solo':
      return enter(1)
    case 'coop':
      return enter(2)
    case 'full':
      return document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen?.()
    case 'sound':
      sound()
      showSound()
      if (dialog.open) $('#message').textContent = audible() ? 'Sound on' : 'Sound off'
      return
    case 'credits':
      modal(
        'Credits',
        '<p>Farm Hands · Cedar Hollow</p><p>Models by tevy, kernelCAD and Quaternius. Landscape materials and sky from Poly Haven. Icons by Lucide. Title illustration created with OpenAI.</p><p><a href="/credits.txt" target="_blank" rel="noopener">Asset sources and licenses</a></p>',
      )
      return menu.refresh()
    case 'guide':
      guide()
      return menu.refresh()
    case 'close':
      if (paused) return showPauseMenu()
      dialog.close()
      return menu.refresh(undefined, true)
    case 'quit':
      return exit()
    case 'swap-controllers': {
      const list = readGamepads()
      if (!paused || players.length !== 2 || list.length < 2) return
      controllersSwapped = !controllersSwapped
      showPauseMenu(list, 'swap-controllers')
      return
    }
    case 'stick-throttle': {
      if (!paused || players[1]?.pad == null) return
      players[1].stickThrottle = !players[1].stickThrottle
      return showPauseMenu(readGamepads(), 'stick-throttle')
    }
    case 'pause':
      return send(p, 'pause')
    case 'camera':
      p.camera = (p.camera + 1) % 3
      return announce(p, ['Chase camera', 'High camera', 'Cab camera'][p.camera])
    case 'farm':
      return p.page ? closeEquipment(p) : shop(p, p.near || 'Shed')
    case 'close-equipment':
      return closeEquipment(p)
    case 'tab':
      return shop(p, id)
    case 'stock':
    case 'buy':
      send(p, 'buy', id, { supply: type === 'stock' })
      return
    case 'unload':
      closeEquipment(p)
      return send(p, 'transfer', id)
    case 'trial':
    case 'use':
    case 'tool':
    case 'park':
    case 'recover':
    case 'return':
      if (p.page) closeEquipment(p)
      break
  }
  send(p, type, id)
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]')
  if (!btn || btn.disabled) return
  click()
  command(btn.dataset.action, Number(btn.closest('[data-index]')?.dataset.index ?? 0))
  if (!dialog.open && document.body.dataset.menuInput !== 'controller') btn.blur()
})
document.addEventListener('pointerdown', () => delete document.body.dataset.menuInput)
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  command(paused ? 'pause' : 'close')
})
screens.addEventListener('submit', (e) => {
  const p = players[Number(e.target.closest('[data-index]')?.dataset.index)]
  if (p?.page !== 'Field signs') return
  e.preventDefault()
  send(p, 'sign', undefined, { text: e.target.querySelector('input').value })
  closeEquipment(p)
})
const keyboard = {
  Space: 'toggle',
  KeyQ: 'cycle',
  KeyC: 'camera',
  Escape: 'pause',
  KeyE: 'farm',
  KeyT: 'transfer',
}
const menuKeys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }
window.addEventListener('keydown', (e) => {
  if (loading || e.ctrlKey || e.metaKey || e.altKey) return
  if (dialog.open) {
    if (e.code === 'Escape' && paused) {
      e.preventDefault()
      if (!e.repeat) command('pause', 0)
    } else if (menuKeys[e.code]) {
      e.preventDefault()
      menu.move(menuKeys[e.code])
    }
    return
  }
  if (!ready) {
    if (e.target === farmCode) {
      if (e.code === 'Enter' && !e.repeat) {
        e.preventDefault()
        command('solo')
      }
      return
    }
    if (menuKeys[e.code]) {
      e.preventDefault()
      menu.move(menuKeys[e.code])
    }
    return
  }
  const p = players[0]
  if (e.target.tagName === 'INPUT') {
    if (e.code === 'Escape' && !e.repeat) {
      const owner = players[Number(e.target.closest('[data-index]')?.dataset.index)]
      if (owner?.page) closeEquipment(owner)
    }
    return
  }
  if (p.page) {
    if (e.code === 'KeyE' || e.code === 'Escape') {
      e.preventDefault()
      if (!e.repeat) closeEquipment(p)
    } else if (menuKeys[e.code]) {
      e.preventDefault()
      p.equipmentNav.move(menuKeys[e.code])
    } else if (['Enter', 'Space'].includes(e.code) && !e.target.closest('.equipment-panel button')) {
      e.preventDefault()
      if (!e.repeat) p.equipmentNav.confirm()
    }
    return
  }
  if (e.code === 'Space' && e.target.closest('.equipment-panel button')) return
  e.preventDefault()
  keys.add(e.code)
  if (!e.repeat && keyboard[e.code]) command(keyboard[e.code], 0)
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  keys.clear()
  players.forEach((p) => p.touch.clear())
})
window.addEventListener('pagehide', () => exit())
screens.addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('[data-touch]')
  if (!btn) return
  btn.setPointerCapture(e.pointerId)
  const touch = players[+btn.closest('[data-index]').dataset.index].touch
  touch.add(btn.dataset.touch)
  btn.onlostpointercapture = () => touch.delete(btn.dataset.touch)
})
const bindings = { 0: 'toggle', 1: 'farm', 2: 'cycle', 3: 'camera', 5: 'transfer', 9: 'pause' }
function stickValue(value = 0) {
  return (Math.sign(value) * Math.max(0, Math.abs(value) - 0.13)) / 0.87
}
let count = -1
function input() {
  const list = readGamepads()
  for (const index of previous.keys()) if (!list.some((pad) => pad.index === index)) previous.delete(index)
  if (count !== list.length) {
    count = list.length
    $('#pads').innerHTML =
      icon('gamepad-2') +
      (count ? count + ' controller' + (count > 1 ? 's' : '') + ' connected' : 'No controllers connected')
    icons()
    if (!count) {
      delete document.body.dataset.controllerLayout
      delete document.body.dataset.menuInput
    }
    if (count < 2) controllersSwapped = false
    if (dialog.open && dialog.dataset.menu === 'pause') showPauseMenu(list)
  }
  const assigned = assignGamepads(list, players.length, controllersSwapped)
  for (const pad of list) {
    const idx = assigned.indexOf(pad)
    const p = players[idx]
    const history = previous.get(pad.index)
    const old = history?.id === pad.id ? history : undefined
    const down = pad.buttons.map(buttonDown)
    const nav = dialog.open || !ready ? menu : p?.page ? p.equipmentNav : null
    const surface = dialog.open ? dialog.dataset.menu : !ready ? 'title' : p?.page || 'drive'
    const direction = menuDirection(pad, old?.direction)
    const now = performance.now()
    const changedDirection = direction !== old?.direction
    const sameSurface = surface === old?.surface
    const next = {
      id: pad.id,
      down,
      surface,
      direction,
      repeatAt: changedDirection || !sameSurface ? now + 340 : old.repeatAt,
    }
    previous.set(pad.index, next)
    if (loading || idx < 0 || idx > 1) continue
    if (!old) {
      // The browser may expose a pad for the first time on a button press.
      // Use that press to show the highlight without activating a choice.
      nav?.activate(pad)
      continue
    }
    const pressed = (n) => down[n] && !old.down[n]
    if (ready && pressed(9) && players[idx]) {
      menu.activate(pad)
      command('pause', idx)
    } else if (nav) {
      if (pressed(1) && (dialog.open || p?.page)) {
        nav.activate(pad)
        if (dialog.open) command(dialog.dataset.menu === 'pause' ? 'pause' : 'close', idx)
        else closeEquipment(p)
      } else if (pressed(0)) {
        nav.activate(pad)
        nav.confirm()
      } else if (direction && (changedDirection || (sameSurface && now >= old.repeatAt))) {
        nav.activate(pad)
        nav.move(direction)
        if (!changedDirection) next.repeatAt = now + 135
      }
    } else if (p) {
      for (const n of [0, 1, 2, 3, 5]) if (pressed(n)) command(bindings[n], idx)
    }
  }
  if (!ready) return
  players.forEach((p, i) => {
    const pad = assigned[i]
    p.pad = pad?.index
    if (p.panelPadId !== pad?.id) {
      p.panelPadId = pad?.id
      p.equipmentNav.identify(pad)
    }
    p.switchPro = isSwitchPro(pad)
    p.controllerName = controllerName(pad)
    const held = (key, btn) => Number((!i && keys.has('Key' + key)) || p.touch.has(btn))
    const steer = held('D', 'right') - held('A', 'left') || stickValue(pad?.axes[0])
    const throttle =
      held('W', 'up') - held('S', 'down') ||
      buttonValue(pad?.buttons[7]) - buttonValue(pad?.buttons[6]) ||
      (p.stickThrottle ? -stickValue(pad?.axes[1]) : 0)
    if (!paused) p.room.send('input', dialog.open || p.page ? { steer: 0, throttle: 0 } : { steer, throttle })
  })
}
input()
setInterval(input, 1000 / 30)
function frame(time) {
  requestAnimationFrame(frame)
  const wallTime = (time - stamp) / 1000,
    dt = Math.min(0.12, wallTime)
  stamp = time
  if (!ready) return
  const state = players[0].room.state
  for (const p of players) {
    p.vehicle = vehicle(p, state)
    if (!p.vehicle) return
  }
  if (state.paused !== paused) {
    paused = state.paused
    keys.clear()
    if (paused) showPauseMenu()
    else dialog.close()
  }
  if (time >= uiTime) {
    uiTime = time + 100
    const image = map(state)
    for (const p of players) {
      updateHud(p, state, image)
      if (!p.page || equipmentRevision(p, state) === p.equipmentRevision) continue
      if (p.page === 'Field signs') {
        // Leave the text field alone while the other player changes the balance.
        p.equipment.querySelector('.money').textContent = usd(state.money) + ' shared'
        p.equipmentRevision = equipmentRevision(p, state)
        continue
      }
      const scroll = p.equipment.querySelector('.equipment-content').scrollTop
      const focused = p.equipment.contains(document.activeElement) ? document.activeElement : null
      refreshEquipment(
        p,
        state,
        focused?.dataset.action ?? p.equipmentNav.choice()?.dataset.action,
        scroll,
        !!focused,
      )
    }
    motors(players, paused)
  }
  scene.render(state, players, paused ? 0 : dt, wallTime)
}
requestAnimationFrame(frame)
