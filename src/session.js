'use strict'
const mineflayer = require('mineflayer')
const logger = require('./logger')
const { authenticate } = require('./auth')
const { joinSurvival } = require('./joinSurvival')
const { watchChat } = require('./chatTrigger')
const { keepInSurvival } = require('./keepInSurvival')
const { watchPuzzles } = require('./puzzle/solver')
const { createTextReader, strip } = require('./text')
const { FatalError, sleep } = require('./util')

const log = logger.create('session')
const chat = logger.create('chat')

const BANNED = /\bbanned\b|blacklisted/i

// One connection, from connect to disconnect. Resolves with { completed }.
function runSession (config, store, shutdown) {
  return new Promise((resolve, reject) => {
    const { host, port, version } = config.server
    log.info(`Connecting to ${host}:${port} (${version}) as ${config.bot.username}`)

    const abort = new AbortController()
    const { signal } = abort
    let completed = false
    let fatal = null

    const bot = mineflayer.createBot({
      host,
      port,
      version,
      username: config.bot.username,
      auth: config.bot.auth,
      hideErrors: true,
      checkTimeoutInterval: 60000
    })

    const connectTimer = setTimeout(() => close(`No spawn within ${config.timeouts.connectMs / 1000}s`), config.timeouts.connectMs)

    function close (reason) {
      log.warn(reason)
      bot._client.end(reason)
      // If the socket never opened, "end" may not fire on its own.
      setTimeout(() => finish(reason), 2000).unref()
    }

    let finished = false
    function finish (reason) {
      if (finished) return
      finished = true
      clearTimeout(connectTimer)
      shutdown.removeEventListener('abort', onShutdown)
      log.warn(`Disconnected: ${reason}`)
      abort.abort(new Error('disconnected'))
      bot._client.socket?.destroy()
      fatal ? reject(fatal) : resolve({ completed })
    }

    const onShutdown = () => close('Shutting down')
    shutdown.addEventListener('abort', onShutdown, { once: true })

    bot.on('messagestr', (message, position) => {
      if (position !== 'game_info' && message.trim()) chat.info(strip(message))
    })
    bot.on('resourcePack', () => bot.acceptResourcePack())
    bot.on('death', () => log.warn('Bot died; respawning'))
    bot.on('error', (err) => {
      log.error(`Connection error: ${err.code || err.message || err}`)
      if (!bot.entity) close('Connection failed')
    })
    bot.on('kicked', (reason) => {
      const text = createTextReader(bot.registry || require('prismarine-registry')(version))(reason) || JSON.stringify(reason)
      log.warn(`Kicked: ${text}`)
      if (BANNED.test(text)) fatal = new FatalError(`Banned from the server: ${text}`)
    })
    bot.once('end', finish)

    bot.once('spawn', async () => {
      clearTimeout(connectTimer)
      log.info('Spawned')
      // Catches any step that hangs without failing.
      const watchdog = setTimeout(() => close('Join sequence timed out'), config.timeouts.sequenceMs)
      try {
        await authenticate(bot, config, store, signal)
        await joinSurvival(bot, config, signal)
        const teleport = () => {
          log.info(`Sending /tpa ${config.teleport.target}`)
          bot.chat(`/tpa ${config.teleport.target}`)
        }
        teleport()
        watchChat(bot, config)
        watchPuzzles(bot, config, signal)
        keepInSurvival(bot, config, signal, teleport)
        // Mineflayer respawns by itself; ask again once the bot is alive.
        bot.on('death', () => bot.once('spawn', () => sleep(2000, signal).then(teleport).catch(() => {})))
        await sleep(5000, signal)
        completed = true
        log.info('Sequence complete; staying online')
      } catch (err) {
        if (signal.aborted) return
        if (err instanceof FatalError) fatal = err
        log.error(err.message)
        close('Restarting the session')
      } finally {
        clearTimeout(watchdog)
      }
    })
  })
}

module.exports = { runSession }
