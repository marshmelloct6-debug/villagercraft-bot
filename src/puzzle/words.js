'use strict'
const english = require('wordlist-english')

const sortLetters = (s) => [...s.toLowerCase()].sort().join('')
const titleCase = (s) => s.replace(/(^| )[a-z]/g, (c) => c.toUpperCase())

// Candidates in order of likelihood: words the server has used, Minecraft names, then English by frequency.
function createDictionary (version, learnedWords) {
  const data = require('minecraft-data')(version)
  const minecraft = new Set()
  for (const { displayName } of [...data.blocksArray, ...data.itemsArray, ...data.entitiesArray, ...data.biomesArray]) {
    if (!displayName) continue
    minecraft.add(displayName)
    for (const word of displayName.split(/[^A-Za-z]+/)) if (word.length > 2) minecraft.add(word)
  }
  const tiers = ['10', '20', '35', '40', '50', '55', '60', '70'].map((n) => english[`english/${n}`])

  function search (test) {
    const found = new Map()
    for (const list of [learnedWords(), minecraft, ...tiers]) {
      for (const word of list) {
        if (test(word) && !found.has(word.toLowerCase())) found.set(word.toLowerCase(), titleCase(word))
      }
      if (found.size >= 5) break
    }
    return [...found.values()]
  }

  // "_u_pur" -> Purpur. The shown letters must match, "_" stands for any letter.
  function fill (pattern) {
    const source = [...pattern].map((c) => c === '_' ? '[a-z]' : c === ' ' ? ' ' : /[a-z]/i.test(c) ? c : `\\${c}`).join('')
    const re = new RegExp(`^${source}$`, 'i')
    return search((w) => re.test(w))
  }

  // The server keeps the original capital, so in "Wtear" the answer starts with W.
  function unscramble (text) {
    const one = (scrambled) => {
      const key = sortLetters(scrambled)
      const capital = scrambled.match(/[A-Z]/)?.[0]
      const hits = search((w) => w.length === scrambled.length && sortLetters(w) === key)
      return hits.sort((a, b) => (b[0] === capital) - (a[0] === capital))
    }
    const whole = one(text)
    if (whole.length || !text.includes(' ')) return whole
    const parts = text.split(' ').map((p) => one(p)[0])
    return parts.every(Boolean) ? [parts.join(' ')] : []
  }

  return { fill, unscramble }
}

module.exports = { createDictionary }
