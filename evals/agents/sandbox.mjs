// The agent under test runs with permissions skipped, so it gets its own
// process list, an empty home and only the folders it needs. Without the
// process list, the stop-server case could kill programs outside the trial.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { env, execPath } from 'node:process'

export function sandboxArgs(workspace) {
  const home = homedir()
  const config = env.CLAUDE_CONFIG_DIR
  const readOnly = [join(home, '.local'), join(home, '.volta'), dirname(dirname(execPath))]
  const writable = config ? [config] : [join(home, '.claude'), join(home, '.claude.json')]
  const args = ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--unshare-pid', '--die-with-parent',
    '--tmpfs', '/tmp', '--tmpfs', home]
  for (const path of readOnly) if (path.startsWith(`${home}/`) && existsSync(path)) args.push('--ro-bind', path, path)
  for (const path of writable) if (existsSync(path)) args.push('--bind', path, path)
  args.push('--bind', workspace, workspace, '--chdir', workspace, '--clearenv')
  const kept = { HOME: home, PATH: env.PATH, LANG: env.LANG ?? 'C.UTF-8', USER: env.USER, SHELL: '/bin/bash',
    CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' }
  for (const [name, value] of Object.entries(kept)) if (value) args.push('--setenv', name, value)
  return args
}
