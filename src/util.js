'use strict'

// Errors that reconnecting will not fix (wrong password, ban).
class FatalError extends Error {}

function sleep (ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const done = () => { signal?.removeEventListener('abort', abort); resolve() }
    const abort = () => { clearTimeout(timer); reject(signal.reason) }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', abort, { once: true })
  })
}

module.exports = { FatalError, sleep }
