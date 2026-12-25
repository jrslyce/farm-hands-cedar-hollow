import {
  createIcons,
  UserRound,
  UsersRound,
  ChevronRight,
  Gamepad2,
  Maximize,
  Volume2,
  VolumeX,
  Pause,
  X,
  Camera,
  Warehouse,
  Wheat,
  Wallet,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  ArrowDownToLine,
  Truck,
} from 'lucide'
import { MODELS, TOOLS, SUPPLIES, PIT } from '../shared.js'
export const $ = (s) => document.querySelector(s)
export const icon = (name) => '<i data-lucide="' + name + '"></i>'
export const icons = () =>
  createIcons({
    icons: {
      UserRound,
      UsersRound,
      ChevronRight,
      Gamepad2,
      Maximize,
      Volume2,
      VolumeX,
      Pause,
      X,
      Camera,
      Warehouse,
      Wheat,
      Wallet,
      ArrowUp,
      ArrowDown,
      ArrowLeft,
      ArrowRight,
      RefreshCw,
      ArrowDownToLine,
      Truck,
    },
  })
export const dialog = $('#dialog')
export const usd = (n) => '$' + n.toLocaleString('en-US')
const button = (key, text, css = '', extra = '') =>
  '<button class="' + css + '" data-action="' + key + '" ' + extra + '>' + text + '</button>'
export function modal(name, html, close = 'close') {
  dialog.innerHTML =
    '<header><h2>' +
    name +
    '</h2>' +
    button(close, icon('x'), 'round', 'aria-label="Close"') +
    '</header>' +
    html +
    '<div id="message" role="status"></div>'
  if (!dialog.open) dialog.showModal()
  icons()
}
export function guide() {
  const rows = [
    ['Drive / reverse', 'W / S', 'RT / LT'],
    ['Steer', 'A / D', 'Left stick'],
    ['Lower / lift • dump', 'Space', 'A / Cross'],
    ['Cycle tools', 'Q', 'X / Square'],
    ['Chase / high / cab', 'C', 'Y / Triangle'],
    ['Farm menu', 'E', 'B / Circle'],
    ['Transfer grain', 'T', 'Right bumper'],
    ['Pause / resume', 'Esc', 'Menu / Options'],
  ]
  modal(
    'Field guide',
    '<h3>Controls</h3><div class="guide"><b>Action</b><b>Keyboard</b><b>Controller</b>' +
      rows
        .map(([a, k, p]) => '<span>' + a + '</span><span><kbd>' + k + '</kbd></span><span>' + p + '</span>')
        .join('') +
      '</div><p>Connect controllers to this screen and press a button on each. With one pad in co-op, P1 uses the keyboard and P2 uses the pad. With two, the lower browser index drives P1. Use the D-pad to move through menus and A to choose.</p><h3>Work together</h3><p>Drive north from the starting line. Lower the cultivator on the stubble and follow the dark furrows with the drill. Wheat ripens after 60 seconds of farm time. Spray and fertilizer each add a bushel per planted square.</p><p>To expand, buy a rock picker under Implements. Clear stones and cultivate the open meadow. Use Field signs to name your patch.</p><h3>Make your first sale</h3><p>Open the shed with E, choose Harvest 660, lower the header and drive straight into the golden wheat. Move within 12 m of a wagon or semi and press T. A wagon can also load a semi.</p><p>Switch to the loaded vehicle. Drive to the gold grate east of the field and press Space to tip the grain for $10 per bushel. The minimap always points north.</p>',
  )
}
export function pauseMenu() {
  modal(
    'Farm paused',
    '<p>All operators are paused. Your crops will wait.</p><div class="pause">' +
      button('pause', 'Resume', 'gold') +
      button('guide', 'Field guide') +
      button('sound', 'Sound') +
      button('quit', 'Save & exit') +
      '</div>',
    'pause',
  )
}
export function farmMenu(player, s, page) {
  const v = player.vehicle
  const tabs = ['Shed', 'Showroom', 'Implements', 'Supplies', 'Field signs']
  const tab = tabs.map((t) => button('tab:' + t, t, t === page ? 'gold' : '')).join('')
  const line = (title, description, items, color, id) =>
    '<div class="row">' +
    (id ? '<img class="preview" src="/vehicles/' + id + '.webp" alt="">' : '') +
    '<div>' +
    (color ? '<span class="colour" style="background:' + color + '"></span>' : '') +
    title +
    '<small>' +
    description +
    '</small></div>' +
    items +
    '</div>'
  const own = (n) => (n ? 'P' + n : 'Farm')
  const buy = (id, m) => button('buy:' + id, usd(m.price), 'gold', m.price > s.money ? 'disabled' : '')
  let body = ''
  if (page === 'Shed') {
    if (v.trial) body = button('return', 'End test drive', 'gold')
    for (const other of s.vehicles.values()) {
      if (other.trial) continue
      const model = MODELS[other.model]
      const meta =
        own(other.owner) +
        ' · ' +
        (model.capacity ? other.grain + ' bu' : TOOLS[other.tool].name) +
        ' · ' +
        Math.round(Math.hypot(v.x - other.x, v.z - other.z)) +
        ' m'
      const canLoad =
        ((v.model === 'combine' && ['semi', 'wagon'].includes(other.model)) ||
          (v.model === 'wagon' && other.model === 'semi')) &&
        v.grain > 0 &&
        !v.transfer &&
        Math.hypot(v.x - other.x, v.z - other.z) <= 12
      const controls =
        other.id === v.id
          ? button('park', 'Park in shed')
          : other.driver
            ? '<b>P' + other.seat + ' driving</b>'
            : button('use:' + other.id, 'Drive', 'gold')
      body += line(
        model.name,
        meta,
        (canLoad ? button('unload:' + other.id, 'Load') : '') + controls,
        model.color,
        other.model,
      )
    }
    body +=
      '<p>Use Load to choose a nearby receiver. Anyone can drive an available vehicle. Park moves you and your machine to an open bay.</p>'
  } else if (page === 'Showroom') {
    for (const [id, m] of Object.entries(MODELS)) {
      body += line(
        m.name,
        Math.round(m.speed * 3.6) + ' km/h · ' + (m.capacity ? m.capacity + ' bu' : 'Tractor'),
        (m.kind === 'tractor' ? button('trial:' + id, 'Try') : '') + buy(id, m),
        m.color,
        id,
      )
    }
    body += '<p>New equipment arrives in the shed. Try a tractor outside the showroom for free.</p>'
  } else if (page === 'Implements') {
    const desc = {
      cultivator: 'Break ground and stubble',
      drill: 'Plant wheat in furrows',
      picker: 'Clear rocks on new land',
      fertilizer: 'Increase yield on seedlings',
      sprayer: 'Protect seedlings for extra grain',
      none: 'Detach the current tool',
    }
    for (const [id, m] of Object.entries(TOOLS)) {
      if (id === 'header') continue
      const owned = s.tools.has(id) || id === 'none'
      body += line(
        m.name,
        desc[id],
        !owned
          ? buy(id, m)
          : v.tool === id
            ? '<b>Attached</b>'
            : button(
                'tool:' + id,
                'Fit',
                '',
                MODELS[v.model].kind !== 'tractor' || v.trial ? 'disabled' : '',
              ),
        m.color,
        id === 'none' ? '' : id,
      )
    }
    body += '<p>Both tractors can use unlocked implements. Switch to a tractor to fit one.</p>'
  } else if (page === 'Supplies') {
    for (const [id, m] of Object.entries(SUPPLIES))
      body += line(
        m.name,
        s[id] + ' in stock · Buy ' + m.amount,
        button('stock:' + id, usd(m.price), 'gold', m.price > s.money ? 'disabled' : ''),
      )
  } else {
    body =
      '<p>Place a sign 3 m to your right, or rename a nearby sign.</p><form class="flex" style="margin-top:16px"><input required maxlength="22" placeholder="Field name" aria-label="Field name"><button class="gold">Place sign</button></form>'
  }
  modal(
    'P' + v.seat + ' · Farm',
    '<div class="money">' + usd(s.money) + ' shared</div><div class="tabs">' + tab + '</div>' + body,
  )
}
const colors = { '.': '#718548', R: '#ebe8cf', C: '#653e26', W: '#f8bf47', G: '#a9db4f', S: '#bb9459' }
export function createMap() {
  const image = document.createElement('canvas')
  image.width = image.height = 110
  const ctx = image.getContext('2d'),
    rows = []
  return (s) => {
    s.field.forEach((r, i) => {
      if (rows[i] === r) return
      rows[i] = r
      for (let j = 0; j < r.length; j++) {
        ctx.fillStyle = colors[r[j]]
        ctx.fillRect(j, i, 1, 1)
      }
    })
    return image
  }
}
export function drawMap(c, image, s, v) {
  const ctx = c.getContext('2d')
  ctx.save()
  ctx.scale(1.4, 1.4)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, 0, 0, 220, 220)
  ctx.translate(110, 110)
  ctx.fillStyle = '#ae9c74'
  ctx.fillRect(36, -44, 8, 144)
  ctx.fillRect(-80, -45, 176, 6)
  ctx.fillStyle = '#493f36'
  ctx.fillRect(-78, -63, 44, 22)
  ctx.fillRect(37, -68, 54, 24)
  ctx.fillStyle = '#ffdf5b'
  ctx.fillRect(PIT.x - 7, -7, 14, 14)
  ctx.fillStyle = 'white'
  ctx.font = 'bold 14px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('N', 0, -91)
  ctx.fillText('SHED', -56, -47)
  ctx.fillText('SHOP', 64, -51)
  ctx.fillStyle = '#191c14'
  ctx.fillText('PIT', 60, 21)
  for (const o of s.vehicles.values()) {
    if (o.id === v.id) continue
    ctx.beginPath()
    ctx.arc(o.x, o.z, o.driver ? 6 : 3.6, 0, 7)
    ctx.fillStyle = o.driver ? '#67edff' : '#183b30'
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.stroke()
  }
  ctx.translate(v.x, v.z)
  ctx.rotate(-v.yaw)
  ctx.beginPath()
  ctx.moveTo(0, -11)
  ctx.lineTo(8, 8)
  ctx.lineTo(0, 5)
  ctx.lineTo(-8, 8)
  ctx.closePath()
  ctx.fillStyle = '#fff'
  ctx.lineWidth = 2.6
  ctx.strokeStyle = '#15341f'
  ctx.stroke()
  ctx.fill()
  ctx.restore()
}
export function hud(index) {
  const div = document.createElement('section')
  div.className = 'hud'
  div.dataset.index = index
  const touch = (id, ic) =>
    '<button aria-label="' + id + '" data-touch="' + id + '">' + icon(ic) + '</button>'
  div.innerHTML =
    '<div class="top"><div class="bar"><strong class="seat"></strong>' +
    icon('wallet') +
    '<span class="cash"></span>' +
    icon('wheat') +
    '<span class="total"></span></div>' +
    button(
      'farm',
      icon('warehouse') + '<span>Farm &nbsp; <kbd>E</kbd></span>',
      'bar',
      'aria-label="Farm menu"',
    ) +
    button('pause', icon('pause'), 'round', 'aria-label="Pause"') +
    '</div><div class="notice"></div><canvas width="308" height="308" class="map"></canvas><div class="dash"><div class="speed"><strong>0</strong> km/h</div><div><strong class="model"></strong><div class="tool"></div></div></div><div class="tips"></div><div class="touch steering">' +
    touch('left', 'arrow-left') +
    touch('right', 'arrow-right') +
    '</div><div class="touch drive">' +
    touch('up', 'arrow-up') +
    touch('down', 'arrow-down') +
    '</div><div class="touch actions">' +
    button('toggle', icon('arrow-down-to-line')) +
    button('cycle', icon('refresh-cw')) +
    button('camera', icon('camera')) +
    button('transfer', icon('truck')) +
    '</div>'
  $('#screens').append(div)
  return div
}
export function updateHud(p, s, image) {
  const v = p.vehicle,
    m = MODELS[v.model],
    div = p.div
  const set = (k, t) => {
    const el = div.querySelector(k)
    if (el.textContent !== t) el.textContent = t
  }
  set('.seat', 'P' + v.seat)
  set('.cash', usd(s.money))
  set('.total', s.harvest + ' bu')
  set('.speed strong', Math.round(v.speed * 3.6) + '')
  set('.model', v.trial ? 'Trial · ' + m.name : m.name)
  const supply = { drill: 'seed', sprayer: 'spray', fertilizer: 'fertilizer' }[v.tool]
  const tool = TOOLS[v.tool].name + (v.tool === 'none' ? '' : v.down ? ' ↓' : ' ↑')
  const level = m.capacity ? v.grain + ' / ' + m.capacity + ' bu' : supply ? s[supply] + ' left' : ''
  const dist = Math.round(Math.hypot(v.x - PIT.x, v.z - PIT.z))
  set(
    '.tool',
    v.dump
      ? 'Tipping…'
      : v.transfer
        ? 'Transferring…'
        : (m.kind === 'wagon' || m.kind === 'semi' ? '' : tool + ' ') +
          level +
          (m.capacity && m.kind !== 'combine' && v.grain ? ' · Pit ' + dist + ' m' : ''),
  )
  const pad = p.pad != null
  p.near =
    Math.hypot(v.x - 52, v.z + 56) < 19 ? 'Showroom' : Math.hypot(v.x - 79, v.z + 56) < 18 ? 'Supplies' : null
  const farm = div.querySelector('[data-action=farm] span')
  const label = (p.near || 'Farm') + ' &nbsp; <kbd>' + (pad ? 'B' : 'E') + '</kbd>'
  if (p.label !== label) {
    farm.innerHTML = label
    p.label = label
  }

  const key = (a, b) => '<kbd>' + (pad ? b : a) + '</kbd> '
  const haul = ['semi', 'wagon'].includes(m.kind)
  const tips = v.trial
    ? button('return', 'End trial')
    : key('Space', 'A') +
      (haul ? 'Dump' : v.down ? 'Raise' : 'Lower') +
      (m.kind === 'tractor' ? key('Q', 'X') + 'Tool' : m.kind === 'semi' ? '' : key('T', 'RB') + 'Transfer') +
      key('C', 'Y') +
      'Camera'
  if (p.tips !== tips) {
    div.querySelector('.tips').innerHTML = tips
    p.tips = tips
  }
  drawMap(div.querySelector('canvas'), image, s, v)
}
