// Pure helpers for the post-deploy phone check (scripts/post-deploy-phone-check.sh,
// hooked into scripts/deploy.mjs). No DOM, no Firebase, no process access.

// Exit codes of scripts/post-deploy-phone-check.sh.
export const EXIT = { PASS: 0, FAIL: 1, USAGE: 2, BLOCKED: 3 }

// Splits the phone-check switches out of the argument list that is passed to
// `firebase deploy`. `--no-phone-check` or GN_SKIP_PHONE_CHECK=1 opts out.
export function parseDeployArgs(argv, env = {}) {
  const rest = argv.filter(arg => arg !== '--no-phone-check')
  const flag = rest.length !== argv.length
  const fromEnv = ['1', 'true', 'yes'].includes(String(env.GN_SKIP_PHONE_CHECK ?? '').trim().toLowerCase())
  return { rest, skip: flag || fromEnv }
}

// True when the firebase args publish to the production hosting site: hosting is
// among the targets (no --only means everything), and no other project, preview
// channel or alias was named.
export function isProductionHostingDeploy(args, productionProject) {
  const list = args[0] === 'deploy' ? args.slice(1) : args
  const value = (name, short) => {
    for (let i = 0; i < list.length; i++) {
      if (list[i] === name || (short && list[i] === short)) return list[i + 1]
      if (list[i].startsWith(`${name}=`)) return list[i].slice(name.length + 1)
    }
    return undefined
  }
  const only = value('--only')
  if (only !== undefined) {
    const targets = only.split(',').map(t => t.trim())
    if (!targets.some(t => t === 'hosting' || t.startsWith('hosting:'))) return false
    if (targets.some(t => t.startsWith('hosting:channel'))) return false
  }
  const project = value('--project', '-P')
  if (project !== undefined && project !== productionProject) return false
  return true
}

// Turns the script's exit code and result.txt into one status for the deploy output.
// result.txt lines look like `PASS | step - note`.
export function summarizePhoneCheck(exitCode, resultText = '') {
  const lines = String(resultText).split('\n').map(l => l.trim()).filter(Boolean)
  const failed = lines.filter(l => /^(FAIL|BLOCKED)\b/.test(l))
  const skipped = lines.some(l => /^SKIPPED\b/.test(l))
  let status
  if (exitCode === EXIT.PASS) status = skipped ? 'SKIPPED' : 'PASS'
  else if (exitCode === EXIT.BLOCKED) status = 'BLOCKED'
  else if (exitCode === EXIT.FAIL) status = 'FAIL'
  else status = 'ERROR'
  return { status, failed, passed: lines.filter(l => l.startsWith('PASS')).length }
}
