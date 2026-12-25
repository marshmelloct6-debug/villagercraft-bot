'use strict'
const log = require('./logger').create('trigger')

// Sends /tpa again whenever the trigger word shows up in chat.
function watchChat (bot, config) {
  const { word, cooldownMs } = config.trigger
  if (!word) return
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`, 'i')
  let last = 0

  bot.on('messagestr', (message, position) => {
    if (position === 'game_info' || !pattern.test(message)) return
    // The cooldown stops chat spam from getting the bot kicked.
    if (Date.now() - last < cooldownMs) return log.info(`"${word}" seen again within ${cooldownMs / 1000}s; ignored`)
    last = Date.now()
    log.info(`"${word}" seen in chat; sending /tpa ${config.teleport.target}`)
    bot.chat(`/tpa ${config.teleport.target}`)
  })
  log.info(`Watching chat for "${word}"`)
}

module.exports = { watchChat }
