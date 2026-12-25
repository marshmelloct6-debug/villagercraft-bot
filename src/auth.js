'use strict'
const log = require('./logger').create('auth')
const { FatalError } = require('./util')

// Order matters: specific replies are checked before the generic prompts.
const PATTERNS = [
  ['wrongPassword', /(wrong|incorrect|invalid) password|password (is )?(wrong|incorrect)/i],
  ['alreadyRegistered', /already (been )?registered|username is (already )?registered/i],
  ['notRegistered', /not (yet )?registered|isn'?t registered/i],
  ['success', /successfully (registered|logged|authenticated)|(registered|logged[ -]?in|authenticated) successfully|(login|registration|authentication) success|you (are|have been) (now )?(logged[ -]?in|registered)|already logged[ -]?in|successful (login|registration)/i],
  ['promptRegister', /\/register\b|please,? register/i],
  ['promptLogin', /\/login\b|please,? log ?in/i]
]

const classify = (text) => PATTERNS.find(([, re]) => re.test(text))?.[0] ?? null

function authenticate (bot, config, store, signal) {
  const { host } = config.server
  const { username, password } = config.bot
  const { authMs, authPromptDelayMs } = config.timeouts

  return new Promise((resolve, reject) => {
    let command = null // the command we sent last
    let attempts = 0
    let replyTimer = null

    const promptTimer = setTimeout(() => {
      send(store.isRegistered(host, username) ? 'login' : 'register')
    }, authPromptDelayMs)

    function send (next) {
      clearTimeout(promptTimer)
      clearTimeout(replyTimer)
      if (++attempts > 3) return finish(new Error('Authentication failed after 3 attempts'))
      command = next
      log.info(`Sending /${next}`)
      bot.chat(next === 'register' ? `/register ${password} ${password}` : `/login ${password}`)
      replyTimer = setTimeout(() => {
        // Unknown wording or silent plugin: carry on. A wrong guess is fixed next time,
        // because the server then says "not registered" or "already registered".
        log.warn(`No recognised reply to /${command}; assuming it worked`)
        succeed()
      }, authMs)
    }

    function succeed () {
      store.setRegistered(host, username, true)
      log.info('Authenticated')
      finish()
    }

    function finish (err) {
      clearTimeout(promptTimer)
      clearTimeout(replyTimer)
      bot.removeListener('messagestr', onMessage)
      signal.removeEventListener('abort', onAbort)
      err ? reject(err) : resolve()
    }

    function onMessage (message) {
      switch (classify(message)) {
        case 'wrongPassword':
          return finish(new FatalError(`Server rejected the password for ${username}. Fix BOT_PASSWORD or use another BOT_USERNAME.`))
        case 'alreadyRegistered':
          store.setRegistered(host, username, true)
          if (command !== 'login') send('login')
          return
        case 'notRegistered':
          store.setRegistered(host, username, false)
          if (command !== 'register') send('register')
          return
        case 'success':
          return succeed()
        case 'promptRegister':
          if (command !== 'register') send('register')
          return
        case 'promptLogin':
          // Registration plugins often answer /register with "now /login".
          if (command !== 'login') { store.setRegistered(host, username, true); send('login') }
      }
    }

    const onAbort = () => finish(signal.reason)
    bot.on('messagestr', onMessage)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

module.exports = { authenticate, classify }
