'use strict'
// Puzzles typed by players. The optional prefix covers "<[Rank]>Name> ", "Name » " and "[Name -> me] ".
const START = '^(?:.*[>»\\]]\\s+)?'
const SUM = '-?\\d{1,6}(?:\\s*[-+*x×/÷]\\s*\\d{1,6}){1,5}'
const rule = (type, body) => [type, new RegExp(`${START}${body}$`, 'i')]

// Repeating text is only allowed for trusted players, see identify().
const ECHO = [
  rule('write', '(?:write|type)(?: out)?(?: the)?(?: word)?\\s*:\\s*`?([^`]{1,60}?)`?'),
  rule('unreverse', '(?:unreverse|reverse)(?: the)?(?: word)?\\s*:\\s*`?([^`]{1,60}?)`?')
]

const RULES = [
  rule('fill', '(?:complete|fill(?: in)?)(?: the)? word\\s*:?\\s*`?([a-z]*_[a-z_]*)`?'),
  rule('unscramble', '(?:unscramble|order|arrange)(?: the)?(?: letters?(?: of)?)?(?: the)?(?: word)?\\s*:\\s*`?([a-z]{3,30})`?'),
  rule('solve', `(?:(?:solve|calculate)\\s*:?\\s*)?(${SUM})\\s*(?:=\\s*\\??)?`),
  rule('answer', '(?:question|q)\\s*:\\s*(.{5,150})')
]

// Who said this line? Returns null unless it is one of the allowed players.
// Signed chat is identified by its sender, so typing someone's name does not pass.
// Lines without a sender (formatted chat, /msg) must start with the name, after rank tags only.
function identify (bot, line, sender, allow) {
  if (sender) {
    const username = Object.values(bot.players ?? {}).find((p) => p.uuid === sender)?.username
    const name = allow.find((n) => n.toLowerCase() === username?.toLowerCase())
    return name ? { name, text: line, private: false } : null
  }
  for (const name of allow) {
    const match = line.match(new RegExp(`^(?:From\\s+)?(?:\\[[^\\[\\]]{0,20}\\]>?\\s*|[<\\[]\\s*)*${name}(?![A-Za-z0-9_])[^>»:\\]]{0,20}[>»:\\]]\\s*(.+)$`, 'i'))
    if (match) return { name, text: match[1], private: /^From |(->|➜|→)\s*(me|you)\b/i.test(line) }
  }
  return null
}

function parsePlayerPuzzle (line, echo = false) {
  for (const [type, re] of echo ? [...ECHO, ...RULES] : RULES) {
    const value = line.match(re)?.[1]
    if (value) return { type, value }
  }
  return null
}

module.exports = { parsePlayerPuzzle, identify }
