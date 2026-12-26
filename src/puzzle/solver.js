'use strict'
const path = require('node:path')
const log = require('../logger').create('puzzle')
const { evaluate, solveFor } = require('./math')
const { createDictionary } = require('./words')
const { createMemory } = require('./memory')
const { askAI } = require('./ai')
const { strip } = require('../text')

// Anchored at the start of the line: player messages begin with their name, so they cannot fake a game.
const PROMPT = /^You have \d+ seconds to ([^:`]+):\s*(?:`(.+)`)?$/
const WINNER = /^\S+ (?:was the (?:fastest|first) to|has correctly) .+?`(.+)` \([\d.]+s\)/
const REVEAL = /^The correct answer was (.+)!$/

function watchPuzzles (bot, config, signal) {
  const { solver } = config
  if (!solver?.enabled) return
  const memory = createMemory(path.join(path.dirname(config.stateFile), 'puzzles.json'))
  const dictionary = createDictionary(config.server.version, memory.words)
  let game = null
  let timers = []

  function stop () {
    timers.forEach(clearTimeout)
    timers = []
  }

  // Sends the best guess first and the next ones only while nobody has won.
  function answer (current, guesses) {
    // A leading "/" would run a command.
    const safe = guesses.map((g) => String(g ?? '').trim()).filter((g) => g && g.length <= 80 && !g.startsWith('/'))
    if (!safe.length) return log.warn(`No answer found for this ${current.type} puzzle`)
    const delay = solver.delayMs + Math.random() * solver.jitterMs - (Date.now() - current.started)
    safe.slice(0, solver.maxGuesses).forEach((guess, i) => {
      timers.push(setTimeout(() => {
        log.info(`Answering: ${guess}`)
        bot.chat(guess)
      }, Math.max(0, delay) + i * solver.guessGapMs))
    })
  }

  function start (action, value) {
    stop()
    game = { type: action.trim(), value, lines: [], started: Date.now() }
    log.info(`Puzzle: ${game.type}${value ? ` "${value}"` : ''}`)
    // "solve for" and "answer" continue on the next chat lines.
    if (game.type === 'solve for' || game.type === 'answer') return
    if (!value) return
    if (/^write/.test(game.type)) return answer(game, [value])
    if (/^unreverse/.test(game.type)) return answer(game, [[...value].reverse().join('')])
    if (/^unscramble/.test(game.type)) return answer(game, dictionary.unscramble(value))
    if (/^fill/.test(game.type)) return answer(game, dictionary.fill(value))
    if (game.type === 'solve') {
      const result = evaluate(value)
      return answer(game, Number.isFinite(result) ? [result] : [])
    }
    log.warn(`Unknown puzzle type: ${game.type}`)
  }

  async function question (current, text) {
    current.question = text
    const known = memory.answer(text)
    if (known) return answer(current, [known])
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) return log.warn('New question and no ANTHROPIC_API_KEY set; will learn the answer')
    try {
      const reply = await askAI(text, solver.ai, apiKey)
      if (game === current && !signal.aborted) answer(current, [reply])
    } catch (err) {
      log.warn(err.message)
    }
  }

  function finish (result) {
    stop()
    if (game.question) memory.learnAnswer(game.question, result)
    else if (/^(fill|unscramble|unreverse)/.test(game.type)) memory.learnWord(result)
    game = null
  }

  function onMessage (raw, position) {
    if (position === 'game_info') return
    const line = strip(raw)
    const prompt = line.match(PROMPT)
    if (prompt) return start(prompt[1], prompt[2])
    if (!game) return
    const result = (line.match(WINNER) ?? line.match(REVEAL))?.[1]
    if (result) return finish(result)
    // Question and equation lines arrive together with the prompt.
    if (Date.now() - game.started > 1500) return
    if (game.type === 'answer' && !game.question && /^`.+`$/.test(line)) return question(game, line.slice(1, -1))
    if (game.type === 'solve for' && !game.solved && /^[^A-Za-z=:]+=\s*-?\d+$/.test(line)) {
      game.lines.push(line)
      const value = solveFor(game.value, game.lines)
      if (value !== null) {
        game.solved = true
        answer(game, [value])
      }
    }
  }

  bot.on('messagestr', onMessage)
  signal.addEventListener('abort', stop, { once: true })
  log.info('Watching for chat games')
}

module.exports = { watchPuzzles }
