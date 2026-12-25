'use strict'
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')

function loadConfig (env = process.env) {
  const file = path.resolve(ROOT, env.CONFIG_FILE || 'config.json')
  const config = JSON.parse(fs.readFileSync(file, 'utf8'))

  // Environment variables override config.json (handy on cloud hosts).
  config.server.host = env.MC_HOST || config.server.host
  config.server.port = Number(env.MC_PORT || config.server.port)
  config.server.version = env.MC_VERSION || config.server.version
  config.bot.username = (env.BOT_USERNAME || config.bot.username || '').trim()
  config.bot.password = env.BOT_PASSWORD || ''
  config.teleport.target = env.TPA_TARGET || config.teleport.target
  config.stateFile = path.resolve(ROOT, env.STATE_FILE || config.stateFile)

  if (!/^[A-Za-z0-9_]{3,16}$/.test(config.bot.username)) {
    throw new Error('Set BOT_USERNAME (or bot.username in config.json): 3-16 letters, digits or _')
  }
  if (!config.bot.password || /\s/.test(config.bot.password)) {
    throw new Error('Set BOT_PASSWORD (in .env or the environment), without spaces')
  }
  return config
}

module.exports = { loadConfig }
