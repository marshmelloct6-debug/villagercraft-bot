'use strict'
const fs = require('node:fs')
const path = require('node:path')
const log = require('./logger').create('state')

// Remembers which accounts have registered, per server.
function createStateStore (file) {
  function read () {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (err) {
      if (err.code !== 'ENOENT') log.warn(`Ignoring unreadable state file: ${err.message}`)
      return {}
    }
  }
  const key = (host, username) => `${host}|${username}`.toLowerCase()

  return {
    isRegistered: (host, username) => Boolean(read()[key(host, username)]?.registered),
    setRegistered (host, username, registered) {
      const data = read()
      data[key(host, username)] = { registered, updatedAt: new Date().toISOString() }
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2))
        fs.renameSync(`${file}.tmp`, file)
        log.info(`Saved registration status: registered=${registered}`)
      } catch (err) {
        // Not fatal: the /login and /register replies correct a missing state.
        log.error(`Could not save ${file}: ${err.message}`)
      }
    }
  }
}

module.exports = { createStateStore }
