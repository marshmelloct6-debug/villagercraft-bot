'use strict'

// Small arithmetic evaluator (+ - * / and parentheses); never eval() chat text.
function evaluate (expression) {
  const tokens = expression.replace(/[x×]/g, '*').replace(/÷/g, '/').match(/\d+(\.\d+)?|[-+*/()]|\S/g) ?? []
  let i = 0
  const factor = () => {
    const t = tokens[i++]
    if (t === '-') return -factor()
    if (t === '(') { const v = sum(); if (tokens[i++] !== ')') return NaN; return v }
    return /^\d/.test(t) ? Number(t) : NaN
  }
  const product = () => {
    let v = factor()
    while (tokens[i] === '*' || tokens[i] === '/') v = tokens[i++] === '*' ? v * factor() : v / factor()
    return v
  }
  const sum = () => {
    let v = product()
    while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + product() : v - product()
    return v
  }
  const value = sum()
  return i === tokens.length ? value : NaN
}

const isSymbol = (t) => !/^(\d+|[-+*/()×÷])$/.test(t)

// Equations such as "✯ + ✯ + ✯ = 30": solve one unknown at a time until the target is known.
function solveFor (target, equations) {
  const known = new Map()
  for (let progress = true; progress && !known.has(target);) {
    progress = false
    for (const equation of equations) {
      const [left, right] = equation.split('=')
      const tokens = left.match(/\d+|\S/gu) ?? []
      const unknown = [...new Set(tokens.filter((t) => isSymbol(t) && !known.has(t)))]
      if (unknown.length !== 1) continue
      const at = (x) => evaluate(tokens.map((t) => t === unknown[0] ? `(${x})` : known.has(t) ? `(${known.get(t)})` : t).join(' ')) - Number(right)
      for (let n = 0; n <= 2000; n++) {
        const x = n % 2 ? (n + 1) / 2 : -n / 2 // 0, 1, -1, 2, -2, ...
        if (at(x) === 0) { known.set(unknown[0], x || 0); progress = true; break }
      }
    }
  }
  return known.get(target) ?? null
}

module.exports = { evaluate, solveFor }
