import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFile, spawnSync } from 'node:child_process'
import { createServer } from 'node:https'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { Client } from '@colyseus/sdk'

async function waitUntil(predicate, description, timeout = 3500) {
  const until = Date.now() + timeout
  while (!predicate()) {
    if (Date.now() > until) throw new Error('Timed out waiting for ' + description)
    await delay(25)
  }
}

async function launch(t, file, overrides = {}) {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env,
      SAVE_PATH: file,
      PORT: '0',
      HOST: '127.0.0.1',
      TLS_KEY: '',
      TLS_CERT: '',
      BACKUP_URL: '',
      BACKUP_TOKEN: '',
      FARM_JOIN_CODE: '',
      ...overrides,
    },
  })
  let logs = ''
  child.stdout.on('data', (data) => {
    logs += data
  })
  child.stderr.on('data', (data) => {
    logs += data
  })
  async function stop() {
    if (child.exitCode !== null || child.signalCode !== null) return
    const exit = once(child, 'exit')
    child.kill('SIGTERM')
    await exit
  }
  t.after(stop)
  await waitUntil(
    () => logs.includes('Cedar Hollow ready at') || child.exitCode !== null,
    'server startup',
  ).catch((error) => {
    throw new Error(error.message + '\n' + logs)
  })
  assert.match(logs, /Cedar Hollow ready at/, logs)
  const endpoint = logs.match(/https?:\/\/127\.0\.0\.1:\d+/)[0]
  async function connect(options = {}) {
    const room = await new Client(endpoint).join('farm', options)
    room.onMessage('notice', () => {})
    await waitUntil(() => room.state?.vehicles?.size >= 5, 'initial state')
    return room
  }
  return { endpoint, connect, stop }
}

test('the shared farm code admits two peers into one room without disclosing the code', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cedar-code-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const host = await launch(t, join(dir, 'farm.json'), { FARM_JOIN_CODE: 'cedar-test-code' })
  const client = new Client(host.endpoint)
  const settings = await fetch(host.endpoint + '/api/join-settings').then((response) => response.json())
  assert.deepEqual(settings, { requiresCode: true })
  await assert.rejects(client.join('farm'), /Incorrect farm code/)
  await assert.rejects(client.join('farm', { code: 'wrong' }), /Incorrect farm code/)
  const a = await host.connect({ code: 'cedar-test-code' })
  const b = await host.connect({ code: ' CEDAR-TEST-CODE ' })
  assert.equal(a.roomId, b.roomId)
  assert.notEqual(a.sessionId, b.sessionId)
  await assert.rejects(host.connect({ code: 'cedar-test-code' }))
  await b.leave()
  await a.leave()
  await host.stop()
})

test(
  'live WS solo harvest, co-op planting, pause, autosave and process restart',
  { timeout: 35000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'cedar-room-'))
    const file = join(dir, 'farm.json')
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const host = await launch(t, file)
    const a = await host.connect()
    const act = (room, type, id) => room.send('act', { type, id })
    const vehicle = (room, id) => room.state.vehicles.get(id)
    const count = (room, stage) => room.state.field.join('').split(stage).length - 1
    assert.equal(a.state.money, 500000)
    assert.equal(vehicle(a, 'tractor1').driver, a.sessionId)
    act(a, 'use', 'combine')
    act(a, 'toggle')
    const drive = (room) => room.send('input', { throttle: 1, steer: 0 })
    const held = new Set([a])
    const timer = setInterval(() => {
      for (const room of held) drive(room)
    }, 75)
    t.after(() => clearInterval(timer))
    await waitUntil(() => a.state.harvest > 0, 'solo harvest')
    held.clear()
    a.send('input', {})
    act(a, 'transfer', 'semi')
    await waitUntil(() => vehicle(a, 'semi').grain > 0, 'combine to semi')
    act(a, 'use', 'tractor1')
    const b = await host.connect()
    assert.notEqual(a.sessionId, b.sessionId)
    assert.equal(a.roomId, b.roomId)
    assert.equal(vehicle(b, 'tractor2').driver, b.sessionId)
    await assert.rejects(host.connect())
    await assert.rejects(new Client(host.endpoint).joinOrCreate('farm'))
    act(a, 'toggle')
    act(b, 'toggle')
    held.add(a)
    held.add(b)
    await waitUntil(() => count(b, 'G') >= 4 && count(a, 'C') >= 4, 'two tractors working the same row', 8500)
    held.clear()
    a.send('input', {})
    b.send('input', {})
    await waitUntil(() => readdirSync(dir).includes('farm.json'), '15s autosave', 16000)
    const readSave = () => JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(readSave().tick, 450)
    assert.ok(readSave().growth.length > 0)
    act(b, 'pause')
    await waitUntil(() => a.state.paused && b.state.paused, 'both views paused')
    const frozen = a.state.toJSON()
    drive(a)
    await delay(250)
    assert.deepEqual(a.state.toJSON(), frozen)
    assert.deepEqual(b.state.toJSON(), frozen)
    act(a, 'pause')
    await waitUntil(() => b.state.clock > frozen.clock, 'growth resumes')
    await b.leave()
    await a.leave()
    await waitUntil(() => readSave().tick > 450, 'leave save')
    await host.stop()
    const saved = readSave()
    assert.deepEqual(readdirSync(dir), ['farm.json'])
    const second = await launch(t, file)
    const restored = await second.connect()
    assert.deepEqual(restored.state.field.toJSON(), frozen.field)
    assert.equal(restored.state.harvest, frozen.harvest)
    assert.equal(vehicle(restored, 'tractor1').z, frozen.vehicles.tractor1.z)
    assert.equal(vehicle(restored, 'tractor2').z, frozen.vehicles.tractor2.z)
    assert.ok(restored.state.clock >= saved.state.clock && restored.state.clock < saved.state.clock + 1)
    assert.equal(vehicle(restored, 'semi').grain, frozen.vehicles.semi.grain)
    await restored.leave()
    await second.stop()
  },
)

test(
  'trusted HTTPS and WSS on loopback, authenticated backup to a local HTTPS stand-in',
  { timeout: 15000 },
  async (t) => {
    if (spawnSync('openssl', ['version']).status !== 0) return t.skip('OpenSSL not installed')
    const dir = mkdtempSync(join(tmpdir(), 'cedar-tls-'))
    const key = join(dir, 'key.pem'),
      cert = join(dir, 'cert.pem')
    const config = join(dir, 'openssl.cnf')
    const file = join(dir, 'farm.json')
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    writeFileSync(
      config,
      '[req]\ndistinguished_name=dn\nx509_extensions=extensions\nprompt=no\n[dn]\nCN=localhost\n[extensions]\nsubjectAltName=IP:127.0.0.1\nbasicConstraints=critical,CA:true\n',
    )
    await promisify(execFile)('openssl', [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      key,
      '-out',
      cert,
      '-days',
      '1',
      '-config',
      config,
    ])
    let request
    const sink = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, async (req, res) => {
      let body = ''
      for await (const chunk of req) body += chunk
      request = { method: req.method, url: req.url, auth: req.headers.authorization, body }
      res.writeHead(204).end()
    })
    sink.listen(0, '127.0.0.1')
    await once(sink, 'listening')
    t.after(() => sink.close())
    const host = await launch(t, file, {
      TLS_KEY: key,
      TLS_CERT: cert,
      NODE_EXTRA_CA_CERTS: cert,
      BACKUP_URL: 'https://127.0.0.1:' + sink.address().port + '/api/farm',
      BACKUP_TOKEN: 'local-test-only',
    })
    // Node reads NODE_EXTRA_CA_CERTS at startup, so the SDK needs a fresh process.
    await promisify(execFile)(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
    import { Client } from '@colyseus/sdk'
    import assert from 'node:assert/strict'
    const endpoint = process.argv[1]
    const status = await fetch(endpoint + '/health')
    assert.equal(status.ok, true)
    const room = await new Client(endpoint).join('farm')
    await room.leave()
  `,
        host.endpoint,
      ],
      { env: { ...process.env, NODE_EXTRA_CA_CERTS: cert }, timeout: 5000 },
    )
    await waitUntil(() => request, 'authenticated backup')
    assert.deepEqual(request, {
      method: 'PUT',
      url: '/api/farm',
      auth: 'Bearer local-test-only',
      body: readFileSync(file, 'utf8'),
    })
    await host.stop()
  },
)
