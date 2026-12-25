import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import https from 'node:https'
import express from 'express'
import { ErrorCode, Room, Server, ServerError, matchMaker } from 'colyseus'
import { WebSocketTransport } from '@colyseus/ws-transport'
import { TICK_RATE } from '../shared.js'
import { Farm } from './farm.js'
import { atomicSave, backupQueue, defaultSave, load } from './storage.js'

const {
  PORT = '2567',
  HOST = '127.0.0.1',
  TLS_KEY,
  TLS_CERT,
  BACKUP_URL,
  BACKUP_TOKEN,
  SAVE_PATH = defaultSave,
  FARM_JOIN_CODE = '',
} = process.env
const joinCode = FARM_JOIN_CODE.trim().toLowerCase()
if (!!TLS_KEY !== !!TLS_CERT) throw new Error('Set both TLS_KEY and TLS_CERT for HTTPS.')
const file = path.resolve(SAVE_PATH)
if (['dist', 'public'].some((dir) => file.startsWith(path.resolve(dir) + path.sep))) {
  throw new Error('SAVE_PATH must be outside web assets.')
}

const farm = new Farm(load(file))
const backup = backupQueue(BACKUP_URL, BACKUP_TOKEN)
function save() {
  try {
    const body = JSON.stringify(farm.snapshot())
    atomicSave(file, body)
    backup.push(body)
  } catch (error) {
    console.error('Unable to write farm save', error)
    for (const op of farm.operators.values()) op.notice('Save failed. Check storage on the host.')
  }
}

class FarmRoom extends Room {
  static async onAuth(_token, options) {
    if (joinCode && (typeof options?.code !== 'string' || options.code.trim().toLowerCase() !== joinCode)) {
      throw new ServerError(ErrorCode.AUTH_FAILED, 'Incorrect farm code.')
    }
    return true
  }

  onCreate() {
    this.state = farm.state
    this.autoDispose = false
    this.maxClients = 2
    this.maxMessagesPerSecond = 120
    this.patchRate = 1000 / TICK_RATE
    this.onMessage('input', (client, msg) => farm.input(client.sessionId, msg))
    this.onMessage('act', (client, msg) => farm.act(client.sessionId, msg))
    this.setFixedTimestep(() => {
      if (farm.step() && farm.tick % (TICK_RATE * 15) === 0) save()
    }, TICK_RATE)
  }

  onJoin(client) {
    farm.join(client.sessionId, (msg) => client.send('notice', msg))
  }

  onLeave(client) {
    farm.leave(client.sessionId)
    save()
  }
}

const server = TLS_KEY
  ? https.createServer({ key: fs.readFileSync(TLS_KEY), cert: fs.readFileSync(TLS_CERT) })
  : http.createServer()
const game = new Server({
  transport: new WebSocketTransport({ server, maxPayload: 4096 }),
  greet: false,
  express(app) {
    app.disable('x-powered-by')
    app.get('/health', (_req, res) => res.json({ ready: true, seats: farm.operators.size }))
    app.get('/api/join-settings', (_req, res) => res.set('Cache-Control', 'no-store').json({ requiresCode: !!joinCode }))
    app.use(express.static('dist'))
  },
})
// No browser may request a second room after the first two seats fill.
matchMaker.controller.exposedMethods = ['join']
matchMaker.controller.standardHttpStatus = true
game.define('farm', FarmRoom)
game.onShutdown(() => backup.drain())
function bindError(error) {
  console.error('Cannot start Cedar Hollow on ' + HOST + ':' + PORT, error.message)
  process.exit(1)
}
server.once('error', bindError)
await game.listen(Number(PORT), HOST)
server.off('error', bindError)
await matchMaker.createRoom('farm', {})
console.log(
  'Cedar Hollow ready at ' + (TLS_KEY ? 'https' : 'http') + '://' + HOST + ':' + server.address().port,
)
