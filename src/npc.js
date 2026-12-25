'use strict'
const { goals, Movements, pathfinder } = require('mineflayer-pathfinder')
const log = require('./logger').create('npc')

// Names live in different places: player NPCs (username/team), mobs and holograms (metadata).
function entityNames (bot, entity, toPlain) {
  const names = []
  if (entity.username) {
    names.push(entity.username)
    const team = bot.teamMap?.[entity.username]
    if (team) names.push(toPlain(team.prefix) + entity.username + toPlain(team.suffix))
    const tab = bot.players[entity.username]?.displayName
    if (tab) names.push(tab.toString())
  }
  for (const [index, value] of Object.entries(entity.metadata ?? {})) {
    // Index 2 is the custom name; text_display entities keep their text further on.
    if (Number(index) === 2 || entity.name === 'text_display') {
      if (typeof value === 'string' || typeof value === 'object') names.push(toPlain(value))
    }
  }
  return names.filter(Boolean)
}

const isHologram = (e) => e.name === 'text_display' || e.name === 'armor_stand'
const isClickable = (e) => !['text_display', 'armor_stand', 'item', 'item_display', 'block_display', 'experience_orb'].includes(e.name)

function findNpc (bot, config, toPlain) {
  const wanted = config.npc.name.toLowerCase()
  const me = bot.entity.position
  const nearby = Object.values(bot.entities)
    .filter((e) => e !== bot.entity && e.position.distanceTo(me) <= config.npc.searchRadius)
    .sort((a, b) => a.position.distanceTo(me) - b.position.distanceTo(me))
  // Exact names first, so a player called "SurvivalFan" does not beat the "Survival" NPC.
  const score = (e) => {
    const names = entityNames(bot, e, toPlain).map((n) => n.toLowerCase())
    if (names.includes(wanted)) return 2
    return names.some((n) => n.includes(wanted)) ? 1 : 0
  }
  const matches = nearby.filter((e) => score(e) > 0).sort((a, b) => score(b) - score(a))

  const direct = matches.find(isClickable)
  if (direct) return direct

  // The label is often a floating hologram above an unnamed NPC: click what stands under it.
  for (const label of matches.filter(isHologram)) {
    const under = nearby.find((e) => isClickable(e) &&
      Math.hypot(e.position.x - label.position.x, e.position.z - label.position.z) <= 1.5 &&
      Math.abs(e.position.y - label.position.y) <= 4)
    if (under) return under
  }
  return matches.find((e) => e.name === 'armor_stand') ?? null
}

async function approach (bot, entity, distance, signal) {
  if (bot.entity.position.distanceTo(entity.position) <= distance) return
  if (!bot.pathfinder) bot.loadPlugin(pathfinder)
  const movements = new Movements(bot)
  movements.canDig = false
  movements.allow1by1towers = false
  movements.scafoldingBlocks = []
  bot.pathfinder.setMovements(movements)

  log.info(`Walking towards the NPC (${bot.entity.position.distanceTo(entity.position).toFixed(1)} blocks away)`)
  let timer
  let poll
  const stop = () => bot.pathfinder.setGoal(null)
  signal.addEventListener('abort', stop, { once: true })
  try {
    const { x, y, z } = entity.position
    await Promise.race([
      bot.pathfinder.goto(new goals.GoalNear(x, y, z, Math.max(1, distance - 1))),
      // Close enough to click counts as arrived, even if the path goal is not met exactly.
      new Promise((resolve) => { poll = setInterval(() => { if (bot.entity.position.distanceTo(entity.position) <= distance) resolve() }, 200) }),
      new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('timed out')), 30000) })
    ])
  } catch (err) {
    log.warn(`Could not walk to the NPC: ${err.message}`)
  } finally {
    clearTimeout(timer)
    clearInterval(poll)
    signal.removeEventListener('abort', stop)
    if (!signal.aborted) stop()
  }
  signal.throwIfAborted()
}

async function clickNpc (bot, config, entity, signal) {
  await approach(bot, entity, config.npc.interactDistance, signal)
  // activateEntity aims 1 block up; facing there already keeps it from waiting on a slow turn.
  await bot.lookAt(entity.position.offset(0, 1, 0), true)
  log.info(`Right-clicking NPC (${entity.username || entity.name}, ${bot.entity.position.distanceTo(entity.position).toFixed(1)} blocks)`)
  await bot.activateEntity(entity)
}

module.exports = { findNpc, clickNpc, entityNames }
