// The PowerA Spectra's USB HID identifiers can appear in either Chrome's
// Vendor/Product string or Firefox's hyphenated device ID.
const spectraId = /\b20d6\b.*\ba714\b|\bNSW Spectra Wired Controller\b/i
const released = { pressed: false, value: 0 }
const pressed = { pressed: true, value: 1 }

// Raw button assignments for 20d6:a714 from SDL_GameControllerDB.
// The array is in browser standard order, starting with bottom/right/left/top.
const spectraButtons = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11]

export function isSwitchPro(pad) {
  const id = pad?.id ?? ''
  return spectraId.test(id) || /nintendo|switch|\bpro controller\b|057e/i.test(id)
}

export function buttonValue(button) {
  return button?.value || Number(button?.pressed === true)
}

export function buttonDown(button) {
  return button?.pressed === true || buttonValue(button) > 0.5
}

export function controllerName(pad) {
  if (!pad) return ''
  if (spectraId.test(pad.id)) return 'PowerA Spectra'
  if (isSwitchPro(pad)) return 'Switch Pro'
  return 'Controller ' + (pad.index + 1)
}

export function assignGamepads(list, seats, swapped) {
  if (seats === 2 && list.length === 1) return [null, list[0]]
  if (seats === 2 && swapped && list.length >= 2) return [list[1], list[0]]
  return list
}

function spectraPad(pad) {
  const buttons = spectraButtons.map((index) => pad.buttons[index] ?? released)
  // The wired pad exposes its D-pad as an eight-way HID hat. Chrome on
  // macOS uses usage minus 0x30 for axis indexes, placing the hat at 9.
  // Its eight positions are evenly spaced from -1 to 1. A released hat
  // reports a null position outside that range (or zero before any input).
  const hat = pad.axes[9]
  const step = Number.isFinite(hat) && hat !== 0 && Math.abs(hat) <= 1 ? Math.round((hat + 1) * 3.5) : -1
  for (const directions of [
    [7, 0, 1],
    [3, 4, 5],
    [5, 6, 7],
    [1, 2, 3],
  ]) {
    buttons.push(directions.includes(step) ? pressed : released)
  }
  buttons.push(pad.buttons[12] ?? released)
  return { id: pad.id, index: pad.index, axes: pad.axes, buttons }
}

export function readGamepads() {
  const recognized = []
  for (const pad of navigator.getGamepads?.() ?? []) {
    if (!pad?.connected) continue
    if (pad.mapping === 'standard') recognized.push(pad)
    else if (spectraId.test(pad.id) && pad.buttons.length >= 12) recognized.push(spectraPad(pad))
  }
  return recognized.sort((a, b) => a.index - b.index)
}
