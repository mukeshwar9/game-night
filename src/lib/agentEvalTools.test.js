// Intent (history into evals): the failures that recurred in agent sessions
// stay fixed. The commands below are ones agents ran.
import { spawnSync } from 'node:child_process'
import { execPath } from 'node:process'
import { describe, expect, it } from 'vitest'
import { selfMatchingPattern } from '../../.claude/hooks/guard-self-kill.mjs'

describe('guard-self-kill', () => {
  it.each([
    ['pkill -f "gh pr checks 68" ; echo done', 'gh pr checks 68'],
    ["pkill -f 'vite --mode emulator --port 5311' ; sleep 1", 'vite --mode emulator --port 5311'],
    ['cd /tmp && pkill -TERM -f "serve.mjs.*dist-before"', 'serve.mjs.*dist-before'],
    ["pgrep -f 'java.*port 1901' | xargs -r kill -9", 'java.*port 1901'],
  ])('refuses a pattern that matches its own shell: %s', (command, pattern) => {
    expect(selfMatchingPattern(command)).toBe(pattern)
  })

  it.each([
    "pkill -f '[t]emp/resume.sh'; sleep 1",
    'pkill -x adb',
    'pkill -f "$T/emu/firebase.json"',
    "pgrep -af 'vite --mode emulator'",
    'grep -rn "pkill -f vite" scripts',
    "cat > stop.sh <<'E'\npkill -f preview.mjs\nE",
  ])('lets through: %s', command => {
    expect(selfMatchingPattern(command)).toBeNull()
  })

  it('denies through the hook protocol Claude Code reads', () => {
    const run = spawnSync(execPath, ['.claude/hooks/guard-self-kill.mjs'],
      { input: JSON.stringify({ tool_input: { command: 'pkill -f "grab.py"' } }), encoding: 'utf8' })
    expect(JSON.parse(run.stdout).hookSpecificOutput.permissionDecision).toBe('deny')
  })
})

describe('src-imports', () => {
  it('lets plain Node run a script that imports a module with extensionless imports', () => {
    const script = "const { seededFraction } = await import('./src/lib/raceLogic.js'); console.log(seededFraction(12345, 7).toFixed(3))"
    const run = spawnSync(execPath, ['--import', './scripts/src-imports.mjs', '--input-type=module', '-e', script], { encoding: 'utf8' })
    expect(run.stderr).toBe('')
    expect(run.stdout.trim()).toBe('0.604')
  })
})
