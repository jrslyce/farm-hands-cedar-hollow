import { buttonDown, isSwitchPro } from './gamepads.js'

const focusable = 'button:enabled, a[href], input:enabled'
const directions = ['up', 'down', 'left', 'right']

export function menuDirection(pad, previousDirection) {
  const dpad = directions.find((_, i) => buttonDown(pad.buttons[12 + i]))
  if (dpad) return dpad
  if (buttonDown(pad.buttons[4])) return 'previous'
  if (buttonDown(pad.buttons[5])) return 'next'

  const [x = 0, y = 0] = pad.axes
  const direction = Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down'
  const threshold = direction === previousDirection ? 0.35 : 0.58
  return Math.max(Math.abs(x), Math.abs(y)) >= threshold ? direction : null
}

export function createMenuNavigation(title, utilities, dialog) {
  return createNavigation(
    () => (dialog.open ? [dialog] : title.hidden ? [] : [title, utilities]),
    () => (dialog.open ? dialog : null),
  )
}

export function createEquipmentNavigation(panel) {
  return createNavigation(
    () => (panel.hidden ? [] : [panel]),
    () => panel.querySelector('.equipment-content'),
    panel,
  )
}

function createNavigation(roots, scroller, panel = null) {
  let selected

  function items() {
    return roots()
      .flatMap((root) => Array.from(root.querySelectorAll(focusable)))
      .filter((element) => element.getClientRects().length)
  }

  function focus(element) {
    if (!element) return
    if (panel) {
      selected?.removeAttribute('data-menu-choice')
      selected = element
      element.setAttribute('data-menu-choice', '')
    } else {
      element.focus({ preventScroll: true })
    }
    const scroll = scroller()
    if (scroll?.contains(element)) element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  function defaultItem(options) {
    const active = options.find((element) => element.hasAttribute('data-menu-default'))
    return active ?? options[0]
  }

  function refresh(preferred, preserveCurrent = false) {
    if (!panel && document.body.dataset.menuInput !== 'controller') return
    const options = items()
    const current = currentItem(options)
    const target = preferred && options.find((element) => element.dataset.action === preferred)
    focus(target || (preserveCurrent && current) || defaultItem(options))
  }

  function identify(pad) {
    const node = panel ?? document.body
    if (pad) node.dataset.controllerLayout = isSwitchPro(pad) ? 'switch' : 'standard'
    else delete node.dataset.controllerLayout
  }

  function activate(pad) {
    identify(pad)
    if (panel) return
    if (document.body.dataset.menuInput === 'controller') return
    document.body.dataset.menuInput = 'controller'
    refresh()
  }

  function move(direction) {
    const options = items()
    const current = currentItem(options)
    const index = options.indexOf(current)
    if (index === -1) return focus(defaultItem(options))

    const forward = direction === 'down' || direction === 'right' || direction === 'next'
    if (!scroller() || direction === 'previous' || direction === 'next') {
      return focus(options[(index + (forward ? 1 : -1) + options.length) % options.length])
    }

    // Use the rendered positions so wrapped tabs and rows with two actions
    // keep working on small screens and at different font sizes.
    const vertical = direction === 'up' || direction === 'down'
    const from = current.getBoundingClientRect()
    let closest
    let best = Infinity
    for (const option of options) {
      if (option === current) continue
      const to = option.getBoundingClientRect()
      const dx = to.left + to.width / 2 - from.left - from.width / 2
      const dy = to.top + to.height / 2 - from.top - from.height / 2
      const ahead = (vertical ? dy : dx) * (forward ? 1 : -1)
      const sideways = Math.abs(vertical ? dx : dy)
      if (ahead <= 10) continue
      if (!vertical && sideways > Math.max(from.height, to.height) / 2) continue
      const score = ahead + sideways * 0.4
      if (score < best) {
        closest = option
        best = score
      }
    }
    if (closest) focus(closest)
    else if (vertical) scroller()?.scrollBy(0, forward ? 110 : -110)
  }

  function currentItem(options) {
    const focused = panel ? selected : document.activeElement
    return options.includes(focused) ? focused : null
  }

  function confirm() {
    const options = items()
    const current = currentItem(options) ?? defaultItem(options)
    if (current?.tagName === 'INPUT') current.focus()
    else current?.click()
  }

  if (panel)
    panel.addEventListener('focusin', ({ target }) => {
      if (target.matches(focusable)) focus(target)
    })

  return { refresh, identify, activate, move, confirm, choice: () => selected }
}
