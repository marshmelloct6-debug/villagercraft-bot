'use strict'
const fs = require('node:fs')
const path = require('node:path')
const log = require('../logger').create('puzzle')
const seed = require('./seed.json')

// Answers the server has revealed, kept next to the registration state.
function createMemory (file) {
  let data = { answers: {}, words: [] }
  try {
    data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }
  } catch (err) {
    if (err.code !== 'ENOENT') log.warn(`Ignoring unreadable ${file}: ${err.message}`)
  }
  const key = (question) => question.trim().toLowerCase()
  const save = () => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify(data, null, 2))
    } catch (err) {
      log.warn(`Could not save ${file}: ${err.message}`)
    }
  }
  return {
    words: () => [...data.words, ...seed.words],
    answer: (question) => data.answers[key(question)] ?? seed.answers[key(question)] ?? null,
    learnAnswer (question, answer) { data.answers[key(question)] = answer; save() },
    learnWord (word) { if (!data.words.includes(word)) { data.words.push(word); save() } }
  }
}

module.exports = { createMemory }
