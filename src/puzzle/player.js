'use strict'
// Puzzles typed by players. The optional prefix covers "<[Rank]>Name> " and "Name » ".
const START = '^(?:.*[>»]\\s+)?'
const SUM = '-?\\d{1,6}(?:\\s*[-+*x×/÷]\\s*\\d{1,6}){1,5}'
const rule = (type, body) => [type, new RegExp(`${START}${body}$`, 'i')]

const RULES = [
  rule('fill', '(?:complete|fill(?: in)?)(?: the)? word\\s*:?\\s*`?([a-z]*_[a-z_]*)`?'),
  rule('unscramble', '(?:unscramble|order|arrange)(?: the)?(?: letters?(?: of)?)?(?: the)?(?: word)?\\s*:\\s*`?([a-z]{3,30})`?'),
  rule('solve', `(?:(?:solve|calculate)\\s*:?\\s*)?(${SUM})\\s*(?:=\\s*\\??)?`),
  rule('answer', '(?:question|q)\\s*:\\s*(.{5,150})')
]

function parsePlayerPuzzle (line) {
  for (const [type, re] of RULES) {
    const value = line.match(re)?.[1]
    if (value) return { type, value }
  }
  return null
}

module.exports = { parsePlayerPuzzle }
