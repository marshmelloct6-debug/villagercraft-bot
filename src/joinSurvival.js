'use strict'
const log = require('./logger').create('survival')
const { findNpc, clickNpc, entityNames } = require('./npc')
const { findItem, useItem } = require('./inventory')
const { createTextReader } = require('./text')
const { sleep } = require('./util')

const TELEPORT_DISTANCE = 64
const COOLDOWN = /wait (\d+) seconds? before (logging|connecting|joining)/i
const MAX_ATTEMPTS = 3

// Resolves true on a server/world switch or a long teleport, false on timeout,
// or { cooldown: seconds } when the server says to try again later.
// Also clicks the matching entry if the NPC or item opens a selector menu.
function watchForWorldChange (bot, config, toPlain, signal) {
  let finish
  let timer
  let settled = false
  const promise = new Promise((resolve, reject) => {
    let last = bot.entity.position.clone()
    const onJoin = () => done('joined a new server')
    const onRespawn = () => done('changed world')
    const onMove = () => {
      if (bot.entity.position.distanceTo(last) > TELEPORT_DISTANCE) done('teleported')
      else last = bot.entity.position.clone()
    }
    const onWindow = async (window) => {
      const item = findItem(window.slots.slice(0, window.inventoryStart), config.item.name, toPlain)
      if (!item) return log.warn(`Menu "${toPlain(window.title)}" opened but has no "${config.item.name}" entry`)
      log.info(`Menu "${toPlain(window.title)}" opened; clicking slot ${item.slot}`)
      try {
        await sleep(500, signal)
        await bot.clickWindow(item.slot, 0, 0)
      } catch (err) {
        log.warn(`Menu click: ${err.message}`)
      }
    }
    const onMessage = (message) => {
      const wait = message.match(COOLDOWN)
      if (wait) finish(null, { cooldown: Number(wait[1]) })
    }
    const onAbort = () => finish(signal.reason)

    function done (how) {
      log.info(`World change detected: ${how}`)
      finish(null, true)
    }
    finish = (err, result) => {
      settled = true
      clearTimeout(timer)
      bot._client.removeListener('login', onJoin)
      bot._client.removeListener('respawn', onRespawn)
      bot.removeListener('forcedMove', onMove)
      bot.removeListener('windowOpen', onWindow)
      bot.removeListener('messagestr', onMessage)
      signal.removeEventListener('abort', onAbort)
      err ? reject(err) : resolve(result)
    }

    bot._client.on('login', onJoin)
    bot._client.on('respawn', onRespawn)
    bot.on('forcedMove', onMove)
    bot.on('windowOpen', onWindow)
    bot.on('messagestr', onMessage)
    signal.addEventListener('abort', onAbort, { once: true })
  })
  promise.catch(() => {})
  return {
    promise,
    // Started after the click, so time spent walking to the NPC does not count.
    startTimeout () {
      if (!settled) timer = setTimeout(() => finish(null, false), config.timeouts.worldChangeMs)
    },
    cancel: () => finish(null, false)
  }
}

// The lobby may still be loading after login, so poll before giving up on the NPC.
async function waitForTarget (bot, config, toPlain, signal) {
  const deadline = Date.now() + config.npc.searchTimeoutMs
  log.info(`Looking for an NPC named "${config.npc.name}"`)
  do {
    const npc = findNpc(bot, config, toPlain)
    if (npc) return { npc }
    await sleep(1000, signal)
  } while (Date.now() < deadline)

  log.warn(`No NPC found; searching the inventory for "${config.item.name}"`)
  const item = findItem(bot.inventory.slots, config.item.name, toPlain)
  return item ? { item } : {}
}

async function trigger (bot, config, toPlain, signal, use) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const result = await attemptOnce(bot, config, toPlain, signal, use)
    if (!result.cooldown) return result
    if (attempt === MAX_ATTEMPTS) break
    log.warn(`Server cooldown: retrying in ${result.cooldown + 2}s`)
    await sleep((result.cooldown + 2) * 1000, signal)
  }
  return false
}

async function attemptOnce (bot, config, toPlain, signal, use) {
  const watcher = watchForWorldChange(bot, config, toPlain, signal)
  try {
    await use()
    watcher.startTimeout()
    log.info('Waiting for the Survival world')
    return await watcher.promise
  } finally {
    watcher.cancel()
  }
}

async function joinSurvival (bot, config, signal) {
  const toPlain = createTextReader(bot.registry)
  const { npc, item } = await waitForTarget(bot, config, toPlain, signal)

  let joined = false
  if (npc) {
    joined = await trigger(bot, config, toPlain, signal, () => clickNpc(bot, config, npc, signal))
    if (!joined) log.warn('Clicking the NPC did not change world; trying the inventory item')
  }
  if (!joined) {
    const fallback = item ?? findItem(bot.inventory.slots, config.item.name, toPlain)
    if (fallback) joined = await trigger(bot, config, toPlain, signal, () => useItem(bot, fallback, signal))
  }
  // Last resort: the lobby's selector menu, where watchForWorldChange clicks the Survival entry.
  if (!joined && config.item.menu) {
    const selector = findItem(bot.inventory.slots, config.item.menu, toPlain)
    if (selector) joined = await trigger(bot, config, toPlain, signal, () => useItem(bot, selector, signal))
  }
  if (!joined) {
    logSurroundings(bot, toPlain)
    throw new Error('Could not reach Survival: no working NPC or item')
  }

  // Some servers send fewer chunks than Mineflayer expects, so a timeout here is not an error.
  await bot.waitForChunksToLoad().catch((err) => log.warn(err.message))
  signal.throwIfAborted()
  await sleep(config.timeouts.worldSettleMs, signal)
  log.info('Survival world loaded')
}

// Printed on failure so the config can be adjusted to what the lobby really contains.
function logSurroundings (bot, toPlain) {
  const seen = Object.values(bot.entities)
    .filter((e) => e !== bot.entity)
    .flatMap((e) => entityNames(bot, e, toPlain).map((n) => `${e.name}:"${n}"@${e.position.distanceTo(bot.entity.position).toFixed(0)}m`))
  log.info(`Named entities nearby: ${seen.slice(0, 30).join(', ') || 'none'}`)
  const items = bot.inventory.items().map((i) => `"${toPlain(i.customName) || i.displayName}"`)
  log.info(`Inventory: ${items.join(', ') || 'empty'}`)
}

module.exports = { joinSurvival }
