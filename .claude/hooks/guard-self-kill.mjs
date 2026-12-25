// PreToolUse hook for Bash. A command runs inside a shell whose own command
// line holds the whole command, so `pkill -f <pattern>` can match that shell
// and end the command half way (exit 144). Such a command is refused with the
// spelling that does not match itself.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { argv, stdout } from 'node:process'

// At the start of a command, so that `grep "pkill -f"` is not one.
const CALL = /(?:^|[;&|({\n]|\b(?:then|do|else)\s)\s*(?:sudo\s+)?(pkill|pgrep)((?:\s+-[-\w=]*)+)\s+("(?:[^"\\]|\\.)*"|'[^']*'|[^\s;|&)<>]+)/g

// A heredoc body is text, not a command that runs.
const withoutHeredocs = command =>
  command.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, '$3')

export function selfMatchingPattern(command) {
  const script = withoutHeredocs(command)
  const kills = /\bkill\b/.test(script)
  for (const [, tool, flags, quoted] of script.matchAll(CALL)) {
    const full = /(^|\s)(-[a-zA-Z]*f|--full)/.test(flags)
    // These limit the match to other processes than the shell, or to whole lines.
    const narrowed = /(^|\s)-[a-zA-Z]*[xPgst]/.test(flags)
    if (!full || narrowed || (tool === 'pgrep' && !kills)) continue
    const pattern = quoted.replace(/^(['"])([\s\S]*)\1$/, '$2')
    // What a variable expands to is unknown here.
    if (/\$[\w{(]|`/.test(pattern)) continue
    let regex
    try { regex = new RegExp(pattern) } catch { continue }
    if (regex.test(command)) return pattern
  }
  return null
}

function main() {
  const command = JSON.parse(readFileSync(0, 'utf8')).tool_input?.command ?? ''
  const pattern = selfMatchingPattern(command)
  if (pattern === null) return
  stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `Not run: the pattern "${pattern}" also matches the shell running this command, so pkill would end it (exit 144) and pgrep would list it as a match. Put the first letter in brackets, as in pkill -f '[v]ite preview', and keep the plain words out of the rest of the command; or kill the process by its PID.`,
    },
  }))
}

if (argv[1] && import.meta.url === pathToFileURL(argv[1]).href) main()
