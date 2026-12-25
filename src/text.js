'use strict'

const strip = (s) => String(s).replace(/§./g, '').trim()

// Turns any Minecraft text (plain, JSON string, NBT, component object) into plain text.
function createTextReader (registry) {
  const ChatMessage = require('prismarine-chat')(registry)
  return function toPlain (value) {
    if (value === null || value === undefined) return ''
    try {
      let v = value
      if (typeof v === 'string') {
        if (!/^[[{"]/.test(v)) return strip(v)
        try { v = JSON.parse(v) } catch { return strip(value) }
      }
      if (typeof v !== 'object') return ''
      return strip(ChatMessage.fromNotch(v).toString())
    } catch {
      return ''
    }
  }
}

module.exports = { createTextReader, strip }
