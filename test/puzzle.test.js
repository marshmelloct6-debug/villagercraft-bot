'use strict'
// Replays chat game lines copied from the server's real chat.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { EventEmitter } = require('node:events')
const { watchPuzzles } = require('../src/puzzle/solver')
const config = require('../config.json')

function setup () {
  const bot = new EventEmitter()
  const sent = []
  bot.chat = (m) => sent.push(m)
  const stop = new AbortController()
  watchPuzzles(bot, {
    server: { version: '1.20.1' },
    solver: { ...config.solver, delayMs: 0, jitterMs: 0, guessGapMs: 50 },
    stateFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'puzzle-')), 'state.json')
  }, stop.signal)
  const say = (...lines) => lines.forEach((l) => bot.emit('messagestr', l, 'system'))
  const wait = () => new Promise((resolve) => setTimeout(resolve, 20))
  return { bot, sent, say, wait, stop }
}

const CASES = [
  ['write out: `LXg9Vx`', 'LXg9Vx'],
  ['write out the word: `Glowstone`', 'Glowstone'],
  ['unreverse the word: `repeerC`', 'Creeper'],
  ['unscramble: `Wtear`', 'Water'],
  ['unscramble: `edesS`', 'Seeds'],
  ['unscramble: `fentoAorn`', 'Afternoon'],
  ['unscramble: `niaR`', 'Rain'],
  ['unscramble: `kooB`', 'Book'],
  ['fill in the word: `_u_pur`', 'Purpur'],
  ['fill in the word: `_kele__n`', 'Skeleton'],
  ['fill in the word: `B_o_k`', 'Block'],
  ['fill in the word: `__ple`', 'Apple'],
  ['fill in the word: `__on`', 'Iron'],
  ['fill in the word: `_un`', 'Sun'],
  ['solve: `95 + 27`', '122'],
  ['solve: `94 - 74`', '20']
]

test('solves each word and sum puzzle within three guesses', async (t) => {
  for (const [prompt, expected] of CASES) {
    const s = setup()
    s.say(`You have 20 seconds to ${prompt}`)
    await new Promise((resolve) => setTimeout(resolve, 150))
    s.stop.abort()
    t.diagnostic(`${prompt} -> ${s.sent.join(', ')}`)
    assert.ok(s.sent.includes(expected), `${prompt}: ${s.sent}`)
  }
})

test('solves symbol equations', async () => {
  const t = setup()
  t.say('You have 20 seconds to solve for: `✗`', '✯ + ✯ + ✯ = 30', '♛ + ♛ + ♛ = 45', '✯ + ♛ + ✗ = 93')
  await t.wait()
  t.stop.abort()
  assert.deepStrictEqual(t.sent, ['68'])
})

test('answers known questions and learns revealed ones', async () => {
  const t = setup()
  t.say('You have 20 seconds to answer:', '`What currency is used in Japan?`')
  await t.wait()
  assert.deepStrictEqual(t.sent, ['Yen'])

  delete process.env.ANTHROPIC_API_KEY
  t.say('You have 20 seconds to answer:', '`What colour is the sky?`')
  await t.wait()
  t.say('The correct answer was Blue!')
  t.say('You have 20 seconds to answer:', '`What colour is the sky?`')
  await t.wait()
  t.stop.abort()
  assert.deepStrictEqual(t.sent, ['Yen', 'Blue'])
})

test('stops guessing once someone wins, and ignores players and commands', async () => {
  const t = setup()
  t.say('<[Mayor]>Bob> You have 20 seconds to write out: `hi`', 'You have 20 seconds to write out: `/pay Bob 100`')
  await t.wait()
  t.say('You have 20 seconds to fill in the word: `__on`')
  await t.wait()
  t.say('sohailx7 was the fastest to fill `Iron` (2.9s) and got a prize!')
  await new Promise((resolve) => setTimeout(resolve, 200))
  t.stop.abort()
  assert.strictEqual(t.sent.length, 1)
})

test('answers puzzles typed by players', async () => {
  const cases = [
    ['complete the word : Z_mbie', 'Zombie'],
    ['23+34', '57'],
    ['<[Mayor]>Bob> 22+23', '45'],
    ['unscramble: Wtear', 'Water'],
    ['question: What currency is used in Japan?', 'Yen']
  ]
  for (const [line, expected] of cases) {
    const t = setup()
    t.bot.emit('messagestr', line, 'chat', null, 'someone')
    await t.wait()
    t.stop.abort()
    assert.deepStrictEqual(t.sent, [expected], line)
  }
})

test('does not echo players or react to ordinary chat', async () => {
  const t = setup()
  for (const line of ['You have 20 seconds to write out: `hi`', 'write out: hi', 'XD', '-21', '57', '24/7', 'order me a pizza']) {
    t.bot.emit('messagestr', line, 'chat', null, 'someone')
  }
  await t.wait()
  t.stop.abort()
  assert.deepStrictEqual(t.sent, [])
})
