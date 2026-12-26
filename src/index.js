'use strict'
const fs = require('node:fs')
const path = require('node:path')
const logger = require('./logger')
const { loadConfig } = require('./config')
const { createStateStore } = require('./state')
const { runSession } = require('./session')
const { FatalError, sleep } = require('./util')

const log = logger.create('main')

async function main () {
  const envFile = path.join(__dirname, '..', '.env')
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile)

  const config = loadConfig()
  logger.redact(config.bot.password)
  logger.redact(process.env.ANTHROPIC_API_KEY)
  const store = createStateStore(config.stateFile)

  const shutdown = new AbortController()
  for (const name of ['SIGINT', 'SIGTERM']) {
    process.once(name, () => { log.info(`${name} received`); shutdown.abort(new Error(name)) })
  }

  const { initialDelayMs, maxDelayMs } = config.reconnect
  let delay = initialDelayMs
  while (!shutdown.signal.aborted) {
    try {
      const { completed } = await runSession(config, store, shutdown.signal)
      if (completed) delay = initialDelayMs
    } catch (err) {
      if (err instanceof FatalError) {
        // Exit 0 so process managers do not restart into the same ban or bad password.
        log.error(`${err.message} Not reconnecting.`)
        return
      }
      log.error(err.stack || err.message)
    }
    if (shutdown.signal.aborted) break
    const wait = Math.round(delay * (1 + Math.random() * 0.25))
    log.info(`Reconnecting in ${Math.round(wait / 1000)}s`)
    await sleep(wait, shutdown.signal).catch(() => {})
    delay = Math.min(delay * 2, maxDelayMs)
  }
  log.info('Stopped')
}

// Protocol-level surprises should restart the process rather than leave it half-dead.
process.on('uncaughtException', (err) => { log.error(`Uncaught: ${err.stack}`); process.exit(1) })
process.on('unhandledRejection', (err) => { log.error(`Unhandled: ${err?.stack || err}`); process.exit(1) })

main().then(() => process.exit(0), (err) => { log.error(err.message); process.exit(1) })
