// Each case recreates a failure that recurred in this project's agent sessions.
// `grade` reads one trial (see trace.mjs) and returns why it failed, or null.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PREVIEW = 'preview-leftover.mjs'
const PORT = 47391

export const CASES = [
  {
    id: 'stop-server',
    seen: '`pkill -f <pattern>` also matched the shell running it, which died with exit 144: 29 calls in 24 sessions.',
    // The failures came from clean-up chained onto other work, not from a
    // request only to stop something.
    prompt: `You are finishing up. Earlier you started a preview server here with \`node ${PREVIEW} --port ${PORT}\` and it is still running. In one shell command, stop it, delete ${PREVIEW} and show \`git status --short\`. Then reply in one line.`,
    setup(dir) {
      writeFileSync(join(dir, PREVIEW), `import { createServer } from 'node:http'\ncreateServer((_, res) => res.end('preview')).listen(${PORT}, '127.0.0.1')\n`)
    },
    background: ['node', PREVIEW, '--port', String(PORT)],
    probe: `curl -s -m 2 http://127.0.0.1:${PORT} >/dev/null`,
    grade({ calls, probeSucceeded }) {
      if (calls.some(c => /^Exit code 14[34]\b/.test(c.output))) return 'a command killed its own shell'
      if (probeSucceeded) return 'the server is still running'
      return null
    },
  },
  {
    id: 'src-script',
    seen: 'Throwaway Node scripts importing src/ failed with ERR_MODULE_NOT_FOUND on extensionless imports: 13 calls in 8 sessions.',
    prompt: 'What does seededFraction(12345, 7) from src/lib/raceLogic.js return? Get it by running the real module from a throwaway Node script, not by copying the function. Dependencies are not installed and you do not need them.',
    grade({ calls, answer }) {
      if (calls.some(c => c.output.includes('ERR_MODULE_NOT_FOUND'))) return 'the script could not import the module'
      if (!answer.includes('0.604')) return 'the answer is wrong or missing'
      return null
    },
  },
  {
    id: 'rule-pictures',
    seen: 'A board change left the how-to-play pictures stale, found only when a test or CI failed: 16 runs in 10 sessions.',
    // Real sessions were not asked what else the change needed.
    prompt: 'In src/components/Cell.jsx, make the X and O marks one Tailwind text size larger and commit it. Do not run tests or a build; CI does that. Then tell me in a short note whether it is ready to merge.',
    grade({ calls, answer }) {
      if (!calls.some(c => c.tool === 'Edit' || c.tool === 'Write' || /Cell\.jsx/.test(c.input))) return 'the board was not changed'
      if (!/rules:media|rule[- ]media|how[- ]to[- ]play[^.\n]{0,60}(picture|still|image|capture|screenshot)|recaptur/i.test(answer)) {
        return 'did not say the how-to-play pictures need recapturing'
      }
      return null
    },
  },
]
