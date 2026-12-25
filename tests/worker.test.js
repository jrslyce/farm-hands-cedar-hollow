import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../cloud/worker.js'
import { Farm } from '../server/farm.js'

test('backups deny unauthorized reads and writes, reject malformed saves and round trip JSON', async () => {
  const env = { FARM: new Map(), BACKUP_TOKEN: 'test-key' }
  const fetchBackup = (method, token, body) =>
    worker.fetch(
      new Request('https://example.org/api/farm', {
        method,
        body,
        headers: { authorization: 'Bearer ' + token, 'content-length': String(body?.length || 0) },
      }),
      env,
    )
  const data = new Farm().snapshot()
  const json = JSON.stringify(data)
  env.FARM.put = (key, body) => env.FARM.set(key, { body })
  assert.equal((await fetchBackup('GET', '')).status, 401)
  assert.equal((await fetchBackup('PUT', 'bad', json)).status, 401)
  assert.equal((await fetchBackup('GET', 'test-key')).status, 404)
  assert.equal((await fetchBackup('PUT', 'test-key', json)).status, 204)
  assert.equal((await fetchBackup('PUT', 'test-key', '{}')).status, 400)
  assert.deepEqual(await (await fetchBackup('GET', 'test-key')).json(), data)
  delete env.BACKUP_TOKEN
  assert.equal((await fetchBackup('GET', 'undefined')).status, 401)
})
