import './styles.css'
import './hud.css'
import { ColyseusSDK } from '@colyseus/sdk'
import { $, icon, icons, dialog, modal, guide, pauseMenu, farmMenu, createMap, hud, updateHud } from './ui.js'
import { sound, audible, click, motors } from './audio.js'

const map = createMap(),
  keys = new Set(),
  previous = new Map()
let players = [],
  scene,
  loading = false,
  selected = 0,
  page = '',
  paused = false,
  stamp = 0,
  uiTime = 0,
  ready = false
const title = $('#title'),
  screens = $('#screens'),
  utilities = $('#utilities'),
  status = $('#status')
const pads = () =>
  Array.from(navigator.getGamepads?.() || [])
    .filter((p) => p?.connected && p.mapping === 'standard')
    .sort((a, b) => a.index - b.index)
function showSound() {
  utilities.querySelector('[data-action=sound]').innerHTML = icon(audible() ? 'volume-2' : 'volume-x')
  icons()
}
showSound()
function announce(p, text) {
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
    if (!scene) scene = await (await import('./scene.js')).createScene()
    status.textContent = 'Connecting to the farm…'
    const url = import.meta.env.VITE_FARM_HOST || location.origin
    for (let i = 0; i < count; i++) {
      const room = await new ColyseusSDK(url).join('farm')
      const p = { room, camera: 0, touch: new Set(), pad: null }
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
    }
    screens.classList.toggle('split', count === 2)
    icons()
    screens.hidden = false
    utilities.hidden = title.hidden = true
    status.textContent = ''
    selected = 0
    page = ''
    paused = false
    ready = true
    uiTime = 0
    if (count === 2 && !pads().length && !matchMedia('(pointer:coarse)').matches)
      announce(players[1], 'Press a button on a controller to join P2')
  } catch (err) {
    console.error(err)
    exit(
      /full|available|matchmak|locked|no rooms/i.test(err.message)
        ? 'Not enough seats open. Cedar Hollow holds two players.'
        : 'Unable to load the farm. Check the game host and WebGL 2.',
    )
  } finally {
    loading = false
    for (const el of title.querySelectorAll('button')) el.disabled = false
  }
}
function exit(msg = '') {
  const old = players
  players = []
  ready = false
  keys.clear()
  motors([], true)
  for (const p of old) {
    clearTimeout(p.timer)
    p.room.leave()
  }
  dialog.close()
  page = ''
  paused = false
  scene?.hide()
  title.hidden = utilities.hidden = false
  screens.hidden = true
  screens.replaceChildren()
  status.textContent = msg
  showSound()
}
function send(p, type, id, extra = {}) {
  p?.room.send('act', { type, id, ...extra })
}
function shop(tab) {
  keys.clear()
  page = tab
  const p = players[selected]
  farmMenu(p, players[0].room.state, tab)
}
function command(action, index = selected) {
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
      return modal(
        'Credits',
        '<p>Farm Hands · Cedar Hollow</p><p>Models by tevy, kernelCAD and Quaternius. Landscape materials and sky from Poly Haven. Icons by Lucide. Title illustration created with OpenAI.</p><p><a href="/credits.txt" target="_blank" rel="noopener">Asset sources and licenses</a></p>',
      )
    case 'guide':
      page = ''
      return guide()
    case 'close':
      if (paused) return pauseMenu()
      page = ''
      dialog.close()
      return
    case 'quit':
      return exit()
    case 'pause':
      if (dialog.open && !paused) {
        dialog.close()
        page = ''
      }
      return send(p, 'pause')
    case 'camera':
      p.camera = (p.camera + 1) % 3
      return announce(p, ['Chase camera', 'High camera', 'Cab camera'][p.camera])
    case 'farm':
      if (dialog.open) return command('close')
      selected = index
      return shop(p.near || 'Shed')
    case 'tab':
      return shop(id)
    case 'stock':
    case 'buy':
      send(p, 'buy', id, { supply: type === 'stock' })
      return
    case 'unload':
      dialog.close()
      page = ''
      return send(p, 'transfer', id)
    case 'trial':
    case 'use':
    case 'tool':
    case 'park':
    case 'return':
      dialog.close()
      page = ''
      break
  }
  send(p, type, id)
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]')
  if (!btn || btn.disabled) return
  click()
  command(btn.dataset.action, Number(btn.closest('[data-index]')?.dataset.index ?? selected))
  if (!dialog.open) btn.blur()
})
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  command(paused ? 'pause' : 'close')
})
dialog.addEventListener('submit', (e) => {
  e.preventDefault()
  send(players[selected], 'sign', undefined, { text: dialog.querySelector('input').value })
  command('close')
})
const keyboard = {
  Space: 'toggle',
  KeyQ: 'cycle',
  KeyC: 'camera',
  Escape: 'pause',
  KeyE: 'farm',
  KeyT: 'transfer',
}
window.addEventListener('keydown', (e) => {
  if (dialog.open) {
    if (e.code === 'Escape' && paused) {
      e.preventDefault()
      if (!e.repeat) command('pause', 0)
      return
    }
    if (e.code === 'KeyE' && !e.repeat && page && e.target.tagName !== 'INPUT') command('close')
    return
  }
  if (!ready || e.ctrlKey || e.metaKey || e.altKey) return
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
function menuButton(n) {
  const buttons = Array.from((dialog.open ? dialog : title).querySelectorAll('button:enabled'))
  const i = buttons.indexOf(document.activeElement)
  if (n === 0) {
    buttons[i < 0 ? 0 : i]?.click()
    return
  }
  if (n === 1 && dialog.open) {
    command(paused ? 'pause' : 'close')
    return
  }
  if (n >= 12 && n <= 15) {
    const direction = n === 12 || n === 14 ? -1 : 1
    buttons[i < 0 ? 0 : (i + direction + buttons.length) % buttons.length]?.focus()
  }
}
const bindings = { 0: 'toggle', 1: 'farm', 2: 'cycle', 3: 'camera', 5: 'transfer', 9: 'pause' }
let count = -1
function input() {
  const list = pads()
  if (count !== list.length) {
    count = list.length
    for (const index of previous.keys()) if (!list.some((p) => p.index === index)) previous.delete(index)
    $('#pads').innerHTML =
      icon('gamepad-2') +
      (count ? count + ' controller' + (count > 1 ? 's' : '') + ' connected' : 'No controllers connected')
    icons()
  }
  const assigned = players.length === 2 && count === 1 ? [null, list[0]] : list
  for (const pad of list) {
    const idx = assigned.indexOf(pad)
    const old = previous.get(pad.index) || []
    const down = pad.buttons.map((b) => b.pressed)
    previous.set(pad.index, down)
    down.forEach((pressed, n) => {
      if (!pressed || old[n] || loading || idx > 1) return
      if (ready && n === 9 && players[idx]) command('pause', idx)
      else if (dialog.open || !ready) menuButton(n)
      else if (players[idx] && bindings[n]) command(bindings[n], idx)
    })
  }
  if (!ready) return
  players.forEach((p, i) => {
    const pad = assigned[i]
    p.pad = pad?.index
    const held = (key, btn) => Number((!i && keys.has('Key' + key)) || p.touch.has(btn))
    const axis = pad?.axes[0] || 0
    const steer =
      held('D', 'right') - held('A', 'left') || (Math.sign(axis) * Math.max(0, Math.abs(axis) - 0.13)) / 0.87
    const throttle =
      held('W', 'up') - held('S', 'down') || (pad?.buttons[7]?.value || 0) - (pad?.buttons[6]?.value || 0)
    if (!paused) p.room.send('input', dialog.open ? { steer: 0, throttle: 0 } : { steer, throttle })
  })
}
input()
setInterval(input, 1000 / 30)
let shopRevision = ''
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
    page = ''
    keys.clear()
    if (paused) pauseMenu()
    else dialog.close()
  }
  if (page && dialog.open) {
    const revision = [state.money, state.tools.size, state.vehicles.size].join()
    if (shopRevision && revision !== shopRevision) {
      const msg = $('#message').textContent,
        scroll = dialog.scrollTop
      shop(page)
      $('#message').textContent = msg
      dialog.scrollTop = scroll
    }
    shopRevision = revision
  } else shopRevision = ''
  if (time >= uiTime) {
    uiTime = time + 100
    const image = map(state)
    for (const p of players) updateHud(p, state, image)
    motors(players, paused)
  }
  scene.render(state, players, paused ? 0 : dt, wallTime)
}
requestAnimationFrame(frame)
