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
  bot.username = 'jijijaja'
  bot.players = { zakaria_tho: { username: 'zakaria_tho', uuid: 'z' }, Bob: { username: 'Bob', uuid: 'b' } }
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

test('answers puzzles from zakaria_tho only', async () => {
  const cases = [
    ['complete the word : Z_mbie', 'chat', 'z', 'Zombie'],
    ['23+34', 'chat', 'z', '57'],
    ['unscramble: Wtear', 'chat', 'z', 'Water'],
    ['write: hello there', 'chat', 'z', 'hello there'],
    ['question: What currency is used in Japan?', 'chat', 'z', 'Yen'],
    ['<[Citizen]>zakaria_tho> 22+23', 'system', null, '45'],
    ['[[Citizen]>zakaria_tho -> me] 2+3', 'system', null, '/msg zakaria_tho 5']
  ]
  for (const [line, position, sender, expected] of cases) {
    const t = setup()
    t.bot.emit('messagestr', line, position, null, sender)
    await t.wait()
    t.stop.abort()
    assert.deepStrictEqual(t.sent, [expected], line)
  }
})

test('ignores other players, fakes and ordinary chat', async () => {
  const t = setup()
  for (const line of ['23+34', 'write: hi', 'zakaria_tho: write: hi', 'You have 20 seconds to write out: `hi`']) {
    t.bot.emit('messagestr', line, 'chat', null, 'b')
  }
  for (const line of ['<Bob> zakaria_tho: 1+1', 'XD', '24/7']) t.bot.emit('messagestr', line, 'system', null, null)
  t.bot.emit('messagestr', 'order me a pizza', 'chat', null, 'z')
  await t.wait()
  t.stop.abort()
  assert.deepStrictEqual(t.sent, [])
})

test('asks the AI for new questions, unknown words and new kinds of game', async (t) => {
  const asked = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    asked.push(JSON.parse(options.body).messages[0].content)
    return { ok: true, json: async () => ({ content: [{ text: 'Answer.' }] }) }
  })
  process.env.ANTHROPIC_API_KEY = 'test'
  t.after(() => delete process.env.ANTHROPIC_API_KEY)
  const games = [
    ['You have 20 seconds to answer:', '`Which block is purple?`'],
    ['You have 20 seconds to unscramble: `Qzxvk`'],
    ['You have 20 seconds to name the odd one out:', 'cow, pig, stone']
  ]
  for (const lines of games) {
    const s = setup()
    s.say(...lines)
    await new Promise((resolve) => setTimeout(resolve, 800))
    s.stop.abort()
    assert.deepStrictEqual(s.sent, ['Answer'], lines[0])
  }
  assert.deepStrictEqual(asked, ['Which block is purple?', 'unscramble: Qzxvk', 'name the odd one out: \ncow, pig, stone'])
})

test('sends [inv] only when the bot itself wins a server game', async () => {
  const t = setup()
  t.say('sohailx7 was the fastest to fill `Iron` (2.9s) and got a prize!')
  t.bot.emit('messagestr', 'jijijaja was the fastest to fill `Iron` (2.9s) and got a prize!', 'chat', null, 'b')
  t.say('You have 20 seconds to unscramble: `niaR`')
  await t.wait()
  t.say('jijijaja has correctly unscrambled `Rain` (2.7s) and got a prize!', 'You have 20 seconds to write out: `abc`')
  await new Promise((resolve) => setTimeout(resolve, 1200))
  t.stop.abort()
  assert.deepStrictEqual(t.sent.filter((m) => m === '[inv]'), ['[inv]'])
})
