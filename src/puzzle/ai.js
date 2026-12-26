'use strict'
// Optional: solves what the local rules cannot, when ANTHROPIC_API_KEY is set.
async function askAI (question, { model, timeoutMs }, apiKey) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: 30,
      system: 'You are playing a quick chat game on a Minecraft server. Reply with only the exact text to type to win: no explanation, no punctuation.',
      messages: [{ role: 'user', content: question }]
    }),
    signal: AbortSignal.timeout(timeoutMs)
  })
  if (!res.ok) throw new Error(`AI request failed with HTTP ${res.status}`)
  const body = await res.json()
  return body.content?.[0]?.text?.trim().split('\n')[0].replace(/[."!]+$/, '') || null
}

module.exports = { askAI }
