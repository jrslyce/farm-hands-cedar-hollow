import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const defaultSave = 'data/farm.json'

export function load(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

export function atomicSave(file, body) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    fs.writeFileSync(temp, body, { mode: 0o600, flag: 'wx', flush: true })
    fs.renameSync(temp, file)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}

// Only one PUT may be in flight. Coalesce additional writes so an older
// snapshot can never finish after a newer one. Local commits never await R2.
export function backupQueue(endpoint, token) {
  if (!endpoint || !token) return { push() {}, drain() {} }
  if (new URL(endpoint).protocol !== 'https:') throw new Error('BACKUP_URL must use HTTPS.')
  let pending
  let running
  async function upload() {
    while (pending) {
      const body = pending
      pending = undefined
      try {
        const response = await fetch(endpoint, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body,
          redirect: 'error',
          signal: AbortSignal.timeout(6000),
        })
        await response.body?.cancel()
        if (!response.ok) throw new Error('HTTP ' + response.status)
      } catch (error) {
        console.warn('Backup failed. Local farm is safe.', error.message)
      }
    }
    running = undefined
  }
  return {
    push(body) {
      pending = body
      running ??= upload()
    },
    drain() {
      return running
    },
  }
}
