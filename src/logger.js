'use strict'
const secrets = new Set()

function write (level, scope, message) {
  let line = `${new Date().toISOString()} ${level.padEnd(5)} [${scope}] ${message}`
  for (const secret of secrets) line = line.split(secret).join('********')
  ;(level === 'ERROR' ? console.error : console.log)(line)
}

module.exports = {
  redact: (secret) => secret && secrets.add(secret),
  create: (scope) => ({
    info: (m) => write('INFO', scope, m),
    warn: (m) => write('WARN', scope, m),
    error: (m) => write('ERROR', scope, m)
  })
}
