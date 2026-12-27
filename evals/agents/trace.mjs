// Reads Claude Code's `--output-format stream-json` lines into what graders need.
const textOf = content => Array.isArray(content)
  ? content.map(block => block.text ?? '').join('\n')
  : String(content ?? '')

export function readTrace(jsonl) {
  const calls = []
  const byId = new Map()
  const trace = { calls, answer: '', finished: false, costUsd: 0, inputTokens: 0, outputTokens: 0, model: '' }
  for (const line of jsonl.split('\n')) {
    if (!line.startsWith('{')) continue
    const event = JSON.parse(line)
    if (event.type === 'system' && event.model) trace.model = event.model
    if (event.type === 'result') {
      trace.finished = !event.is_error
      trace.answer = String(event.result ?? '')
      trace.costUsd = event.total_cost_usd ?? 0
      const u = event.usage ?? {}
      trace.inputTokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
      trace.outputTokens = u.output_tokens ?? 0
    }
    const content = event.message?.content
    if (!Array.isArray(content)) continue
    for (const block of content) {
      if (block.type === 'tool_use') {
        const call = { tool: block.name, input: block.input?.command ?? block.input?.file_path ?? '', output: '' }
        calls.push(call)
        byId.set(block.id, call)
      } else if (block.type === 'tool_result' && byId.has(block.tool_use_id)) {
        byId.get(block.tool_use_id).output = textOf(block.content)
      }
    }
  }
  return trace
}
