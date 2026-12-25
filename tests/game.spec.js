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
test('harvest, change machines, split-screen, pause and gamepad assignment', async ({ page }) => {
  const errors = record(page)
  const sockets = []
  page.on('websocket', (ws) => sockets.push(ws))
  await page.addInitScript(() => {
    window.pads = []
    window.attach = (index) =>
      window.pads.push({
        mapping: 'standard',
        connected: true,
        index,
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
        axes: [0, 0],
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
  await page.evaluate(() => window.attach(4))
  await click('coop')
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
  await capture(page, 'pause')
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).not.toBeVisible()
  await page.evaluate(() => window.attach(1))
  await tap(1, 3)
  await expect(page.locator('.notice').first()).toContainText('High camera')
  await tap(0, 3)
  await expect(page.locator('.notice').last()).toContainText('High camera')
  await press(1, 7, true)
  await expect(speed.first()).not.toHaveText('0')
  await press(1, 7, false)
  await expect(speed.last()).toHaveText('0')
  await tap(0, 1)
  await expect(page.locator('h2')).toContainText('P2')
  await click('tab:Supplies')
  await click('stock:seed')
  await expect(page.locator('.cash')).toHaveText(['$499,100', '$499,100'])
  await click('close')
  await page.keyboard.press('e')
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
  expect(errors).toEqual([])
  await page.close()
})
