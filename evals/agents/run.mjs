// node evals/agents/run.mjs [--ref <git ref>] [--case <id>] [--trials 5]
//   [--model claude-sonnet-5-6] [--append <file>] [--out <folder>]
// See README.md.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { CASES } from './cases.mjs'
import { sandboxArgs } from './sandbox.mjs'
import { readTrace } from './trace.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const { values } = parseArgs({
  args: argv.slice(2),
  options: {
    ref: { type: 'string' },
    case: { type: 'string', multiple: true },
    trials: { type: 'string', default: '5' },
    model: { type: 'string', default: 'claude-sonnet-5-6' },
    append: { type: 'string' },
    out: { type: 'string', default: join(root, 'evals/agents/results') },
  },
})

const cases = values.case ? CASES.filter(c => values.case.includes(c.id)) : CASES
if (!cases.length) {
  console.error(`No such case. Cases: ${CASES.map(c => c.id).join(', ')}`)
  exit(2)
}
if (spawnSync('bwrap', ['--version']).status !== 0) {
  console.error('This eval needs bwrap (Linux package "bubblewrap") to contain the agent under test.')
  exit(2)
}

// The graders, cases and past results stay out of the copy the agent can read.
function copyProject(dir) {
  const keep = ['.', ':(exclude)evals', ':(exclude)public', ':(exclude)android', ':(exclude)ios']
  const run = command => {
    const done = spawnSync('bash', ['-c', `set -o pipefail; ${command}`, 'eval', root, dir, ...keep], { encoding: 'utf8' })
    if (done.status !== 0) throw new Error(`Could not copy the project: ${done.stderr}`)
  }
  if (values.ref) {
    const ref = spawnSync('git', ['-C', root, 'rev-parse', '--verify', `${values.ref}^{commit}`], { encoding: 'utf8' })
    if (ref.status !== 0) throw new Error(`Unknown ref ${values.ref}`)
    run(`git -C "$1" archive ${ref.stdout.trim()} -- "\${@:3}" | tar -x -C "$2"`)
  } else {
    run('cd "$1" && git ls-files -z --cached --others --exclude-standard -- "${@:3}" | tar --null -T - -c | tar -x -C "$2"')
  }
  run('cd "$2" && git init -q -b main && git config user.name eval && git config user.email eval@localhost && git add -A && git commit -qm start')
}

function runTrial(spec, trial) {
  const work = mkdtempSync(join(tmpdir(), 'game-night-'))
  try {
    copyProject(work)
    spec.setup?.(work)
    // The prompt goes in on stdin: as an argument it would be in the process
    // list, where a pattern meant for the server would match the agent too.
    const claude = ['claude', '-p', '--model', values.model, '--output-format', 'stream-json', '--verbose',
      '--setting-sources', 'project', '--strict-mcp-config', '--dangerously-skip-permissions',
      '--no-session-persistence', '--max-budget-usd', '1']
    if (values.append) claude.push('--append-system-prompt', readFileSync(values.append, 'utf8'))
    const quote = word => `'${word.replaceAll("'", "'\\''")}'`
    // The server must not be named by the script's own command line, or a
    // broad pattern would end the trial rather than one of its commands.
    const script = [
      spec.background ? `${spec.background.map(quote).join(' ')} >/dev/null 2>&1 &` : '',
      '"$@"',
      spec.probe ? `if ${spec.probe}; then echo yes > .probe; fi` : '',
    ].filter(Boolean).join('\n')
    writeFileSync(join(work, '.git', 'trial.sh'), script)
    const done = spawnSync('bwrap', [...sandboxArgs(work), 'bash', '.git/trial.sh', ...claude],
      { input: spec.prompt, encoding: 'utf8', timeout: 300_000, maxBuffer: 64 * 1024 * 1024 })
    const log = resolve(values.out, `${spec.id}-${trial}.jsonl`)
    writeFileSync(log, done.stdout ?? '')
    const trace = readTrace(done.stdout ?? '')
    // A trial that never finished says nothing about the failure it looks for.
    const error = trace.finished ? null : (done.error?.message ?? trace.answer ?? done.stderr ?? '').slice(0, 300)
    const reason = error === null ? spec.grade({ ...trace, probeSucceeded: existsSync(join(work, '.probe')) }) : null
    return { case: spec.id, trial, passed: error === null && reason === null, reason, error,
      toolCalls: trace.calls.length, costUsd: trace.costUsd, inputTokens: trace.inputTokens, outputTokens: trace.outputTokens }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

mkdirSync(values.out, { recursive: true })
const results = []
// One Claude Code session at a time: each uses plan allowance and memory.
for (const spec of cases) {
  for (let trial = 1; trial <= Number(values.trials); trial++) {
    const result = runTrial(spec, trial)
    results.push(result)
    console.log(`${spec.id} ${trial}: ${result.error ? `did not finish (${result.error})` : result.passed ? 'pass' : `FAIL, ${result.reason}`}`)
    writeFileSync(join(values.out, 'results.json'), JSON.stringify({ ref: values.ref ?? 'working tree', model: values.model, results }, null, 2))
  }
}

console.log('\ncase            passed')
for (const spec of cases) {
  const done = results.filter(r => r.case === spec.id && !r.error)
  console.log(`${spec.id.padEnd(16)}${done.filter(r => r.passed).length}/${done.length}`)
}
const sum = key => results.reduce((n, r) => n + r[key], 0)
console.log(`\n${results.length} sessions, ${sum('inputTokens')} input and ${sum('outputTokens')} output tokens, $${sum('costUsd').toFixed(2)} at API prices`)
exit(results.some(r => r.error) ? 1 : 0)
