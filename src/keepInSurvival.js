'use strict'
const log = require('./logger').create('rejoin')
const { joinSurvival } = require('./joinSurvival')
const { findNpc, entityNames } = require('./npc')
const { findItem, itemNames } = require('./inventory')
const { createTextReader } = require('./text')
const { sleep } = require('./util')

// What is only there in the lobby: the NPC, the "survival" item, the selector menu item.
function lobbyMarkers (bot, config, toPlain) {
  const found = []
  const wanted = config.npc.name.toLowerCase()
  const npc = findNpc(bot, config, toPlain)
  // Exact name: a nearby player called "SurvivalFan" is not the NPC.
  if (npc && entityNames(bot, npc, toPlain).some((n) => n.toLowerCase() === wanted)) found.push('npc')
  for (const [marker, name] of [['item', config.item.name], ['selector', config.item.menu]]) {
    const item = name && findItem(bot.inventory.slots, name, toPlain)
    if (item && itemNames(item, toPlain).some((n) => n.toLowerCase() === name.toLowerCase())) found.push(marker)
  }
  return found
}

// Call once in Survival. Goes back there every time the server moves the bot to the lobby.
function keepInSurvival (bot, config, signal, onArrive) {
  const toPlain = createTextReader(bot.registry)
  // Anything also visible in Survival cannot tell the two apart.
  const ignored = new Set(lobbyMarkers(bot, config, toPlain))
  if (ignored.size) log.warn(`Also present in Survival, so not used to detect the lobby: ${[...ignored].join(', ')}`)
  const inLobby = () => lobbyMarkers(bot, config, toPlain).some((m) => !ignored.has(m))
  let busy = false

  async function check () {
    if (busy) return
    busy = true
    let delay = config.rejoin.initialDelayMs
    try {
      for (;;) {
        await sleep(config.timeouts.worldSettleMs, signal) // let the new world's entities and items arrive
        if (!inLobby()) return
        log.warn('Back in the lobby; rejoining Survival')
        // A step that hangs drops the connection, and reconnecting starts over.
        const watchdog = setTimeout(() => bot._client.end('Rejoin timed out'), config.timeouts.sequenceMs)
        try {
          await joinSurvival(bot, config, signal)
          onArrive()
          delay = config.rejoin.initialDelayMs
        } catch (err) {
          signal.throwIfAborted()
          log.warn(`${err.message}; trying again in ${Math.round(delay / 1000)}s`)
          await sleep(delay, signal)
          delay = Math.min(delay * 2, config.rejoin.maxDelayMs)
        } finally {
          clearTimeout(watchdog)
        }
      }
    } catch (err) {
      if (!signal.aborted) log.error(err.message)
    } finally {
      busy = false
    }
  }

  // The proxy announces a server switch with "login" or "respawn".
  bot._client.on('login', check)
  bot._client.on('respawn', check)
}

module.exports = { keepInSurvival }
