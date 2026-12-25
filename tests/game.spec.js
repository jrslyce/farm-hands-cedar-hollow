import { test, expect } from '@playwright/test'
import { PNG } from 'pngjs'
function record(page) {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
    if (msg.text().startsWith('Render')) console.log(msg.text())
  })
  return errors
}
async function capture(page, name) {
  const png = PNG.sync.read(await page.screenshot({ path: 'artifacts/' + name + '.png' }))
  const colors = new Set()
  for (let y = (png.height * 0.3) | 0; y < png.height * 0.7; y += 5)
    for (let x = (png.width * 0.15) | 0; x < png.width * 0.85; x += 5)
      colors.add(png.data.readUInt32LE((y * png.width + x) * 4))
  expect(colors.size).toBeGreaterThan(120)
}
test('harvest, controller menus and split-screen with Bluetooth Pro and USB Spectra inputs', async ({
  page,
}) => {
  const errors = record(page)
  const sockets = []
  page.on('websocket', (ws) => sockets.push(ws))
  await page.addInitScript(() => {
    window.pads = []
    window.attach = (index, id = '', mapping = 'standard') =>
      window.pads.push({
        id,
        mapping,
        connected: true,
        index,
        buttons: Array.from({ length: mapping === 'standard' ? 17 : 14 }, () => ({
          pressed: false,
          value: 0,
        })),
        axes: mapping === 'standard' ? [0, 0] : [0, 0, 0, 0, 0, 0, 0, 0, 0, 9 / 7],
      })
    Object.defineProperty(navigator, 'getGamepads', { value: () => window.pads })
  })
  const press = async (i, n, active) =>
    page.evaluate(
      ([i, n, active]) => (window.pads[i].buttons[n] = { pressed: active, value: +active }),
      [i, n, active],
    )
  const tap = async (i, n) => {
    await press(i, n, true)
    await page.waitForTimeout(220)
    await press(i, n, false)
    await page.waitForTimeout(60)
  }
  const tapSpectraHat = async (position) => {
    await page.evaluate(
      (value) => {
        window.pads[0].axes[9] = value
      },
      (2 * position) / 7 - 1,
    )
    await page.waitForTimeout(220)
    await page.evaluate(() => {
      window.pads[0].axes[9] = 9 / 7
    })
    await page.waitForTimeout(60)
  }
  const click = (action) =>
    page
      .locator('[data-action="' + action + '"]:visible')
      .first()
      .click()
  await page.goto('/?profile')
  await page.evaluate(() => document.fonts.ready)
  await capture(page, 'menu')
  await click('solo')
  await expect(page.locator('.model')).toHaveText('Cedar 145')
  await capture(page, 'chase')
  await page.evaluate(() => window.attach(4))
  await press(0, 7, true)
  await expect(page.locator('.speed strong')).not.toHaveText('0')
  await press(0, 7, false)
  await expect(page.locator('.speed strong')).toHaveText('0')
  await page.evaluate(() => (window.pads = []))
  await page.keyboard.press('c')
  await page.keyboard.press('c')
  await expect(page.locator('.notice')).toHaveText('Cab camera')
  await capture(page, 'driver')
  await page.keyboard.press('c')
  await page.keyboard.press('e')
  await click('use:combine')
  await expect(page.locator('.model')).toContainText('Harvest')
  await page.keyboard.press('Space')
  await page.keyboard.down('w')
  await expect(page.locator('.total')).not.toHaveText('0 bu')
  await page.keyboard.up('w')
  await capture(page, 'harvest')
  await page.keyboard.press('t')
  await expect(page.locator('.notice')).toContainText('Unloading')
  await page.keyboard.press('e')
  await click('use:tractor1')
  await expect(page.locator('.model')).toHaveText('Cedar 145')
  await page.keyboard.press('Escape')
  await click('quit')
  await expect.poll(async () => (await (await page.request.get('/health')).json()).seats).toBe(0)
  await page.evaluate(() => {
    window.attach(4, 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')
    window.pads[0].buttons[0] = { pressed: true, value: 1 }
  })
  await expect(page.locator('#pads')).toContainText('1 controller connected')
  await expect(page.locator('[data-action=solo]')).toBeFocused()
  // The connection gesture must not accidentally start solo.
  await press(0, 0, false)
  await page.evaluate(() => {
    window.pads[0].axes[1] = 0.85
  })
  await expect(page.locator('[data-action=coop]')).toBeFocused()
  await page.evaluate(() => {
    window.pads[0].axes[1] = 0
  })
  await expect(page.locator('[data-action=coop]')).toHaveCSS('outline-style', 'solid')
  await tap(0, 0)
  await expect(page.locator('.model')).toHaveText(['Cedar 145', 'Atlas 190'])
  expect(sockets.length).toEqual(3)
  await page.keyboard.press('Space')
  await tap(0, 0)
  await expect(page.locator('.tool')).toHaveText([/Cultivator ↓/, /Seed drill ↓/])
  await page.keyboard.down('w')
  await press(0, 7, true)
  await page.waitForTimeout(7500)
  await page.keyboard.up('w')
  await press(0, 7, false)
  const speed = page.locator('.speed strong')
  await expect(speed).toHaveText(['0', '0'])
  const stock = page.locator('.tool').last()
  await expect(stock).not.toContainText('600 left')
  await capture(page, 'couch')
  await tap(0, 9)
  await expect(page.locator('dialog')).toContainText('Farm paused')
  await expect(page.getByRole('button', { name: 'Resume' })).toBeFocused()
  await capture(page, 'pause')
  // Some adapters provide a button value without setting the pressed flag.
  await page.evaluate(() => {
    window.pads[0].buttons[13] = { pressed: false, value: 1 }
  })
  await expect(page.getByRole('button', { name: 'Field guide' })).toBeFocused()
  await press(0, 13, false)
  await tap(0, 0)
  await expect(page.locator('dialog h2')).toHaveText('Field guide')
  await tap(0, 1)
  await expect(page.locator('dialog h2')).toHaveText('Farm paused')
  await tap(0, 0)
  await expect(page.locator('dialog')).not.toBeVisible()
  await page.evaluate(() => {
    window.attach(6, 'NSW Spectra Wired Controller (Vendor: 20d6 Product: a714)', '')
    // Feed the late-connected controller first. The smaller browser index
    // still belongs to the Bluetooth controller.
    window.pads.reverse()
    window.attach(2, 'Unmapped generic joystick', '')
  })
  await expect(page.locator('#pads')).toContainText('2 controllers connected')
  await expect(page.locator('.controller-name')).toHaveText(['Switch Pro', 'PowerA Spectra'])
  await tap(1, 3)
  await expect(page.locator('.notice').first()).toContainText('High camera')
  await tap(0, 3)
  await expect(page.locator('.notice').last()).toContainText('High camera')
  await page.evaluate(() => {
    window.pads[0].buttons[7] = { pressed: true, value: 0 }
  })
  await expect(speed.last()).not.toHaveText('0')
  await expect(speed.first()).toHaveText('0')
  await press(0, 7, false)
  await tap(0, 2)
  const p1Equipment = page.locator('.hud[data-index="0"] .equipment-panel')
  const p2Equipment = page.locator('.hud[data-index="1"] .equipment-panel')
  const choice = (panel) => panel.locator('[data-menu-choice]')
  await expect(p2Equipment.getByRole('heading')).toHaveText('P2 · Farm')
  await expect(p2Equipment).toBeVisible()
  await expect(p1Equipment).not.toBeVisible()
  await expect(page.locator('dialog')).not.toBeVisible()
  await expect(choice(p2Equipment)).toHaveAttribute('data-action', 'tab:Shed')
  const rightView = await page.locator('.hud[data-index="1"]').boundingBox()
  const rightMenu = await p2Equipment.boundingBox()
  expect(rightMenu.x).toBeGreaterThanOrEqual(rightView.x)
  expect(rightMenu.x + rightMenu.width).toBeLessThanOrEqual(rightView.x + rightView.width)
  await expect(speed.last()).toHaveText('0')
  await press(1, 7, true)
  await expect(speed.first()).not.toHaveText('0')
  await expect(speed.last()).toHaveText('0')
  await capture(page, 'couch-equipment-right')
  await press(1, 7, false)
  await tap(1, 1)
  await expect(p1Equipment).toBeVisible()
  await tap(1, 15)
  await expect(choice(p1Equipment)).toHaveAttribute('data-action', 'tab:Showroom')
  await expect(choice(p2Equipment)).toHaveAttribute('data-action', 'tab:Shed')
  for (let tab = 0; tab < 3; tab++) await tapSpectraHat(2)
  await expect(choice(p2Equipment)).toHaveAttribute('data-action', 'tab:Supplies')
  await tap(0, 1)
  await expect(p2Equipment.getByRole('button', { name: '$900' })).toBeVisible()
  await tapSpectraHat(4)
  await expect(choice(p2Equipment)).toHaveAttribute('data-action', 'stock:seed')
  await tap(0, 1)
  await expect(page.locator('.cash')).toHaveText(['$499,100', '$499,100'])
  await expect(choice(p2Equipment)).toHaveAttribute('data-action', 'stock:seed')
  await expect(choice(p1Equipment)).toHaveAttribute('data-action', 'tab:Showroom')
  await expect(p1Equipment.getByRole('button', { name: 'Recover Vehicle' })).toBeVisible()
  await p2Equipment.getByRole('button', { name: 'Shed' }).click()
  await tap(0, 4)
  await expect(choice(p2Equipment)).toHaveAttribute('data-action', 'recover')
  await tap(0, 1)
  await expect(page.locator('.notice').last()).toHaveText('Vehicle recovered to a clear spot.')
  await expect(page.locator('.notice').first()).not.toContainText('Vehicle recovered')
  await expect(p2Equipment).not.toBeVisible()
  await expect(p1Equipment).toBeVisible()
  await tap(0, 9)
  await expect(page.locator('dialog h2')).toHaveText('Farm paused')
  await expect(page.locator('.controller-pairing')).toContainText('P2 · PowerA Spectra')
  await tap(1, 5)
  await tap(1, 5)
  await expect(page.getByRole('button', { name: 'Swap controllers' })).toBeFocused()
  await tap(1, 0)
  await expect(page.locator('.controller-name')).toHaveText(['PowerA Spectra', 'Switch Pro'])
  await tap(1, 0)
  await expect(page.locator('.controller-name')).toHaveText(['Switch Pro', 'PowerA Spectra'])
  await tap(1, 5)
  await expect(page.getByRole('button', { name: 'P2 stick throttle · Off' })).toBeFocused()
  await tap(1, 0)
  await expect(page.getByRole('button', { name: 'P2 stick throttle · On' })).toBeFocused()
  await tap(1, 9)
  await expect(page.locator('dialog')).not.toBeVisible()
  await expect(p1Equipment).toBeVisible()
  await page.evaluate(() => {
    window.pads[0].axes[1] = -1
  })
  await expect(speed.last()).not.toHaveText('0')
  await expect(speed.first()).toHaveText('0')
  await page.evaluate(() => {
    window.pads[0].axes[1] = 0
  })
  await tap(1, 1)
  await expect(p1Equipment).not.toBeVisible()
  await tap(1, 1)
  await expect(p1Equipment.getByRole('heading')).toHaveText('P1 · Farm')
  await click('tab:Showroom')
  await capture(page, 'showroom')
  await click('trial:ridge')
  await expect(page.locator('.model').first()).toContainText('Trial')
  await click('return')
  await expect(page.locator('.model').first()).toHaveText('Cedar 145')
  expect(errors).toEqual([])
})
test('phone landscape and portrait', async ({ browser, baseURL }) => {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 844, height: 390 },
  })
  const errors = record(page)
  await page.goto(baseURL)
  await page.evaluate(() => document.fonts.ready)
  await capture(page, 'phone-menu')
  await page.tap('[data-action=solo]')
  await expect(page.locator('.hud')).toBeVisible()
  await capture(page, 'phone')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(500)
  await capture(page, 'portrait')
  await page.tap('[data-action=camera]')
  await expect(page.locator('.notice')).toContainText('High camera')
  expect(errors).toEqual([])
  await page.tap('.hud [data-action=pause]')
  await page.tap('dialog [data-action=quit]')
  await expect.poll(async () => (await (await page.request.get(baseURL + '/health')).json()).seats).toBe(0)
  await page.setViewportSize({ width: 844, height: 390 })
  await page.tap('[data-action=coop]')
  await expect(page.locator('.hud')).toHaveCount(2)
  await page.locator('.hud').last().locator('[data-action=camera]').tap()
  await expect(page.locator('.notice').last()).toContainText('High camera')
  await capture(page, 'phone-coop')
  const mobileP2 = page.locator('.hud').last()
  await mobileP2.getByRole('button', { name: 'Farm menu' }).tap()
  await expect(mobileP2.locator('.equipment-panel')).toBeVisible()
  await expect(page.locator('.hud').first().locator('.equipment-panel')).not.toBeVisible()
  await mobileP2.getByRole('button', { name: 'Implements' }).tap()
  await capture(page, 'phone-coop-equipment')
  await mobileP2.getByRole('button', { name: 'Close equipment menu' }).tap()
  expect(errors).toEqual([])
  await page.close()
})
