'use strict'
// End-to-end tests against a small fake Minecraft server running on localhost.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const mc = require('minecraft-protocol')
const nbt = require('prismarine-nbt')
const { loadConfig } = require('../src/config')
const { createStateStore } = require('../src/state')
const { runSession } = require('../src/session')
const { classify } = require('../src/auth')
const { FatalError } = require('../src/util')

const VERSION = '1.20.1'
const data = require('minecraft-data')(VERSION)

// A flat stone floor at y=63, so the bot's physics and pathfinding really run.
function sendFloor (client) {
  const Chunk = require('prismarine-chunk')(VERSION)
  for (let cx = -2; cx <= 2; cx++) {
    for (let cz = -2; cz <= 2; cz++) {
      const chunk = new Chunk({ minY: -64, worldHeight: 384 })
      for (let x = 0; x < 16; x++) {
        for (let z = 0; z < 16; z++) chunk.setBlockStateId({ x, y: 63, z }, data.blocksByName.stone.defaultState)
      }
      client.write('map_chunk', {
        x: cx, z: cz, heightmaps: nbt.comp({}), chunkData: chunk.dump(), blockEntities: [], trustEdges: true,
        skyLightMask: [], blockLightMask: [], emptySkyLightMask: [], emptyBlockLightMask: [], skyLight: [], blockLight: []
      })
    }
  }
}

async function fakeServer ({ npc, item, wrongPassword, npcX = 2, cooldown = false, chatAfterTpa = [], shutdowns = 0, deaths = 0, accounts = new Set() }) {
  const server = mc.createServer({ 'online-mode': false, host: '127.0.0.1', port: 0, version: VERSION })
  const received = []
  const say = (client, text) => client.write('system_chat', { content: JSON.stringify({ text }), isActionBar: false })

  server.on('playerJoin', (client) => {
    client.on('error', () => {})
    client.write('login', { ...data.loginPacket, entityId: client.id + 1000 })
    if (npcX > 3) sendFloor(client)
    client.write('position', { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, flags: 0, teleportId: 1 })
    client.write('update_health', { health: 20, food: 20, foodSaturation: 5 })

    const spawnNpc = () => {
      client.write('spawn_entity', {
        entityId: 5, objectUUID: '00000000-0000-0000-0000-000000000005', type: data.entitiesByName.villager.id,
        x: npcX, y: 64, z: 0, pitch: 0, yaw: 0, headPitch: 0, objectData: 0, velocity: { x: 0, y: 0, z: 0 }
      })
      client.write('entity_metadata', {
        entityId: 5, metadata: [{ key: 2, type: 'optional_component', value: JSON.stringify({ text: '§aSurvival' }) }]
      })
    }
    if (npc) spawnNpc()
    if (item) {
      const empty = { present: false }
      const items = Array(46).fill(empty)
      items[40] = {
        present: true, itemId: data.itemsByName.compass.id, itemCount: 1,
        nbtData: nbt.comp({ display: nbt.comp({ Name: nbt.string('{"text":"Survival"}') }) })
      }
      client.write('window_items', { windowId: 0, stateId: 1, items, carriedItem: empty })
    }

    let authed = false
    const changeWorld = (how) => {
      if (!authed) return
      received.push(how)
      if (npc) client.write('entity_destroy', { entityIds: [5] })
      client.write('respawn', {
        dimension: 'minecraft:overworld', worldName: 'minecraft:survival', hashedSeed: [0, 0], gamemode: 0,
        previousGamemode: 255, isDebug: false, isFlat: false, copyMetadata: true, portalCooldown: 0
      })
      // Real servers send health again in the new world.
      client.write('update_health', { health: 20, food: 20, foodSaturation: 5 })
    }
    client.on('use_entity', (p) => {
      if (p.target !== 5) return
      if (cooldown) {
        cooldown = false
        return say(client, 'Unable to connect to survival: You must wait 1 seconds before logging-in again.')
      }
      changeWorld('npc')
    })
    client.on('use_item', () => changeWorld('item'))
    client.on('client_command', () => client.write('update_health', { health: 20, food: 20, foodSaturation: 5 }))
    client.on('chat_command', ({ command }) => {
      const [name, arg] = command.split(' ')
      received.push(name === 'tpa' ? command : name)
      if (name === 'tpa' && shutdowns > 0) {
        shutdowns--
        setTimeout(() => {
          client.write('login', { ...data.loginPacket, entityId: client.id + 1000 })
          client.write('position', { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, flags: 0, teleportId: 2 })
          spawnNpc()
        }, 1000)
      }
      if (name === 'tpa' && deaths > 0) {
        deaths--
        setTimeout(() => client.write('update_health', { health: 0, food: 20, foodSaturation: 5 }), 500)
      }
      if (name === 'tpa') chatAfterTpa.splice(0).forEach((text) => setTimeout(() => say(client, text), 200))
      if (wrongPassword) return say(client, 'Wrong password!')
      if (name === 'register') {
        if (accounts.has(client.username)) return say(client, 'This username is already registered.')
        accounts.add(client.username)
        authed = true
        say(client, 'Successfully registered!')
      }
      if (name === 'login') {
        if (!accounts.has(client.username)) return say(client, 'You are not registered!')
        authed = true
        say(client, 'Successfully logged in!')
      }
    })
  })

  await new Promise((resolve) => server.on('listening', resolve))
  return { server, received, port: server.socketServer.address().port }
}

function setup (port) {
  const stateFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bot-')), 'state.json')
  const config = loadConfig({ BOT_USERNAME: 'TestBot', BOT_PASSWORD: '12345678', MC_HOST: '127.0.0.1', MC_PORT: String(port), STATE_FILE: stateFile })
  Object.assign(config.timeouts, { authPromptDelayMs: 300, authMs: 3000, worldChangeMs: 1500, worldSettleMs: 100 })
  config.npc.searchTimeoutMs = 1500
  return { config, store: createStateStore(stateFile) }
}

// Run one session and stop it once /tpa has reached the server.
async function runOnce (config, store, received) {
  const stop = new AbortController()
  const session = runSession(config, store, stop.signal)
  const poll = setInterval(() => { if (received.some((c) => c.startsWith('tpa'))) setTimeout(() => stop.abort(), 100) }, 100)
  const guard = setTimeout(() => stop.abort(), 25000)
  try { return await session } finally { clearInterval(poll); clearTimeout(guard) }
}

test('registers on first connection, logs in afterwards, clicks the NPC', async (t) => {
  const fake = await fakeServer({ npc: true })
  t.after(() => fake.server.close())
  const { config, store } = setup(fake.port)

  await runOnce(config, store, fake.received)
  assert.deepStrictEqual(fake.received, ['register', 'npc', 'tpa zakaria_tho'])
  assert.ok(store.isRegistered('127.0.0.1', 'TestBot'))

  fake.received.length = 0
  await runOnce(config, store, fake.received)
  assert.deepStrictEqual(fake.received, ['login', 'npc', 'tpa zakaria_tho'])
})

test('sends /tpa again when chat says the trigger word', async (t) => {
  const fake = await fakeServer({ npc: true, chatAfterTpa: ['<Bob> zakjiX', '<Bob> ZakJi!', '<Bob> zakji'] })
  t.after(() => fake.server.close())
  const { config, store } = setup(fake.port)
  const stop = new AbortController()
  const session = runSession(config, store, stop.signal)
  setTimeout(() => stop.abort(), 18000)
  await session
  // Once on join, once for "ZakJi!"; the lookalike word and the repeat within the cooldown are ignored.
  assert.deepStrictEqual(fake.received.filter((c) => c.startsWith('tpa')), ['tpa zakaria_tho', 'tpa zakaria_tho'])
})

test('rejoins Survival each time it is sent back to the lobby', async (t) => {
  const fake = await fakeServer({ npc: true, shutdowns: 2 })
  t.after(() => fake.server.close())
  const { config, store } = setup(fake.port)
  const stop = new AbortController()
  const session = runSession(config, store, stop.signal)
  setTimeout(() => stop.abort(), 35000)
  await session
  const visit = ['npc', 'tpa zakaria_tho']
  assert.deepStrictEqual(fake.received, ['register', ...visit, ...visit, ...visit])
})

test('sends /tpa again each time it dies', async (t) => {
  const fake = await fakeServer({ npc: true, deaths: 2 })
  t.after(() => fake.server.close())
  const { config, store } = setup(fake.port)
  const stop = new AbortController()
  const session = runSession(config, store, stop.signal)
  setTimeout(() => stop.abort(), 20000)
  await session
  assert.deepStrictEqual(fake.received.filter((c) => c.startsWith('tpa')), Array(3).fill('tpa zakaria_tho'))
})

test('retries after a server cooldown', async (t) => {
  const fake = await fakeServer({ npc: true, cooldown: true })
  t.after(() => fake.server.close())
  const { config, store } = setup(fake.port)
  await runOnce(config, store, fake.received)
  assert.deepStrictEqual(fake.received, ['register', 'npc', 'tpa zakaria_tho'])
})

test('walks to a distant NPC before clicking it', async (t) => {
  const fake = await fakeServer({ npc: true, npcX: 24 })
  t.after(() => fake.server.close())
  const { config, store } = setup(fake.port)
  let x = 0
  fake.server.on('playerJoin', (client) => client.on('packet', (packet, meta) => {
    if (meta.name.startsWith('position')) x = packet.x
  }))
  await runOnce(config, store, fake.received)
  assert.deepStrictEqual(fake.received, ['register', 'npc', 'tpa zakaria_tho'])
  assert.ok(x > 20, `bot only reached x=${x}`)
})

test('uses the inventory item when there is no NPC', async (t) => {
  const fake = await fakeServer({ item: true })
  t.after(() => fake.server.close())
  const { config, store } = setup(fake.port)
  await runOnce(config, store, fake.received)
  assert.deepStrictEqual(fake.received, ['register', 'item', 'tpa zakaria_tho'])
})

test('recovers when the saved state is stale', async (t) => {
  const fake = await fakeServer({ npc: true, accounts: new Set(['TestBot']) })
  t.after(() => fake.server.close())
  const { config, store } = setup(fake.port)
  await runOnce(config, store, fake.received)
  assert.deepStrictEqual(fake.received.slice(0, 2), ['register', 'login'])
})

test('stops for good on a wrong password', async (t) => {
  const fake = await fakeServer({ wrongPassword: true })
  t.after(() => fake.server.close())
  const { config, store } = setup(fake.port)
  await assert.rejects(runOnce(config, store, fake.received), FatalError)
})

test('returns for a reconnect when the server is unreachable', async () => {
  const { config, store } = setup(1)
  const result = await runSession(config, store, new AbortController().signal)
  assert.strictEqual(result.completed, false)
})

test('classifies common auth messages', () => {
  assert.strictEqual(classify('Please register using /register <password> <password>'), 'promptRegister')
  assert.strictEqual(classify('Please login with /login <password>'), 'promptLogin')
  assert.strictEqual(classify('Welcome to the server'), null)
})
