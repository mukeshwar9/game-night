import { describe, it, expect } from 'vitest'
import { EXIT, parseDeployArgs, isProductionHostingDeploy, summarizePhoneCheck } from './postDeployCheckLogic'

describe('parseDeployArgs', () => {
  it('strips --no-phone-check and keeps the firebase args', () => {
    expect(parseDeployArgs(['--only', 'hosting', '--no-phone-check'])).toEqual({ rest: ['--only', 'hosting'], skip: true })
  })
  it('reads GN_SKIP_PHONE_CHECK', () => {
    expect(parseDeployArgs([], { GN_SKIP_PHONE_CHECK: '1' }).skip).toBe(true)
    expect(parseDeployArgs([], { GN_SKIP_PHONE_CHECK: '0' }).skip).toBe(false)
    expect(parseDeployArgs([], {}).skip).toBe(false)
  })
})

describe('isProductionHostingDeploy', () => {
  const prod = 'game-night-91464'
  it('accepts the default and hosting targets', () => {
    expect(isProductionHostingDeploy(['deploy', '--only', 'hosting'], prod)).toBe(true)
    expect(isProductionHostingDeploy(['deploy', '--only', 'hosting,database'], prod)).toBe(true)
    expect(isProductionHostingDeploy(['deploy'], prod)).toBe(true)
    expect(isProductionHostingDeploy(['deploy', '--project', prod], prod)).toBe(true)
  })
  it('rejects deploys without hosting, other projects and preview channels', () => {
    expect(isProductionHostingDeploy(['deploy', '--only', 'database'], prod)).toBe(false)
    expect(isProductionHostingDeploy(['deploy', '--only', 'functions'], prod)).toBe(false)
    expect(isProductionHostingDeploy(['deploy', '--project=staging'], prod)).toBe(false)
    expect(isProductionHostingDeploy(['deploy', '-P', 'staging'], prod)).toBe(false)
    expect(isProductionHostingDeploy(['deploy', '--only', 'hosting:channel'], prod)).toBe(false)
  })
})

describe('summarizePhoneCheck', () => {
  it('maps exit codes to a status', () => {
    expect(summarizePhoneCheck(EXIT.PASS, 'PASS | home - ok\n').status).toBe('PASS')
    expect(summarizePhoneCheck(EXIT.FAIL, 'FAIL | home - no\n').status).toBe('FAIL')
    expect(summarizePhoneCheck(EXIT.BLOCKED, 'BLOCKED | unlock 4a - locked').status).toBe('BLOCKED')
    expect(summarizePhoneCheck(7, '').status).toBe('ERROR')
  })
  it('treats a SKIPPED result as skipped, not passed', () => {
    expect(summarizePhoneCheck(EXIT.PASS, 'SKIPPED | phones - adb missing').status).toBe('SKIPPED')
  })
  it('lists failed steps and counts passes', () => {
    const r = summarizePhoneCheck(1, 'PASS | a - x\nPASS | b - y\nFAIL | c - z\nSKIP | d - not run\n')
    expect(r.passed).toBe(2)
    expect(r.failed).toEqual(['FAIL | c - z'])
  })
})
