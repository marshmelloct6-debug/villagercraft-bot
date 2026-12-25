'use strict'
const log = require('./logger').create('inventory')
const { sleep } = require('./util')

function itemNames (item, toPlain) {
  return [toPlain(item.customName), item.displayName, item.name].filter(Boolean)
}

function findItem (items, name, toPlain) {
  const wanted = name.toLowerCase()
  return items.filter(Boolean).find((i) => itemNames(i, toPlain).some((n) => n.toLowerCase().includes(wanted))) ?? null
}

async function useItem (bot, item, signal) {
  log.info(`Right-clicking inventory item (slot ${item.slot})`)
  const hotbarStart = bot.inventory.hotbarStart
  if (item.slot >= hotbarStart && item.slot < hotbarStart + 9) {
    bot.setQuickBarSlot(item.slot - hotbarStart)
  } else {
    await bot.equip(item, 'hand')
  }
  await sleep(500, signal)
  bot.activateItem()
  await sleep(250, signal)
  bot.deactivateItem()
}

module.exports = { findItem, useItem, itemNames }
