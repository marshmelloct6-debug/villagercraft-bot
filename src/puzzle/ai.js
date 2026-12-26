'use strict'
// Optional: answers new general-knowledge questions when ANTHROPIC_API_KEY is set.
async function askAI (question, { model, timeoutMs }, apiKey) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: 30,
      system: 'This is a quick trivia game. Reply with only the answer, as short as possible, with no punctuation.',
      messages: [{ role: 'user', content: question }]
    }),
    signal: AbortSignal.timeout(timeoutMs)
  })
  if (!res.ok) throw new Error(`AI request failed with HTTP ${res.status}`)
  const body = await res.json()
  return body.content?.[0]?.text?.trim().split('\n')[0].replace(/[."!]+$/, '') || null
}

module.exports = { askAI }
