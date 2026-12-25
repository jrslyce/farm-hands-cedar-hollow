import { defineConfig } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const baseURL = 'http://127.0.0.1:2699'
export default defineConfig({
  workers: 1,
  timeout: 120000,
  expect: { timeout: 15000 },
  use: {
    baseURL,
    channel: process.env.PW_BROWSER || 'chrome',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    viewport: { width: 1280, height: 720 },
  },
  webServer: {
    command: 'node server/index.js',
    url: baseURL + '/health',
    env: {
      PORT: '2699',
      HOST: '127.0.0.1',
      SAVE_PATH: join(mkdtempSync(join(tmpdir(), 'farm-browser-')), 'farm.json'),
      TLS_KEY: '',
      TLS_CERT: '',
      BACKUP_URL: '',
      BACKUP_TOKEN: '',
      FARM_JOIN_CODE: '',
    },
  },
})
