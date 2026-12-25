import http from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reloadRules, tendEmulator } from '../../tests/e2e/emulator-care.js'

describe('reloadRules', () => {
  let server, url, stored, status
  beforeEach(async () => {
    stored = '{ "rules": { ".read": true } } // kept'
    status = 200
    server = http.createServer(async (req, res) => {
      let body = ''
      for await (const chunk of req) body += chunk
      if (req.headers.authorization !== 'Bearer owner') res.statusCode = 401
      else if (status !== 200) res.statusCode = status
      else if (req.method === 'PUT') stored = body
      res.end(req.method === 'GET' ? stored : '')
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${server.address().port}/`
  })
  afterEach(() => new Promise(resolve => server.close(resolve)))

  it('puts back the same rules with text that differs every time', async () => {
    const original = stored
    const seen = []
    for (const count of [1, 2, 3]) {
      await reloadRules(count, url)
      expect(stored.startsWith(original)).toBe(true)
      expect(stored.slice(original.length).trim()).toMatch(/^\/\/[^\n]*$/)
      seen.push(stored)
    }
    expect(new Set(seen).size).toBe(3)
  })

  it('fails when the emulator refuses', async () => {
    status = 500
    await expect(reloadRules(1, url)).rejects.toThrow('500')
  })
})

describe('tendEmulator', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('reloads on every beat until it is stopped', async () => {
    const reload = vi.fn().mockResolvedValue()
    const stop = tendEmulator({ reload, onDead: vi.fn(), everyMs: 100 })
    await vi.advanceTimersByTimeAsync(350)
    expect(reload.mock.calls.map(([count]) => count)).toEqual([1, 2, 3])
    stop()
    await vi.advanceTimersByTimeAsync(1000)
    expect(reload).toHaveBeenCalledTimes(3)
  })

  it('forgives a hiccup and reports a dead emulator once', async () => {
    const onDead = vi.fn()
    const down = new Error('fetch failed')
    const reload = vi.fn().mockRejectedValueOnce(down).mockRejectedValueOnce(down).mockResolvedValueOnce().mockRejectedValue(down)
    tendEmulator({ reload, onDead, everyMs: 100, retryMs: 10, tries: 3 })
    await vi.advanceTimersByTimeAsync(130)
    expect(reload).toHaveBeenCalledTimes(3)
    expect(onDead).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5000)
    expect(onDead).toHaveBeenCalledExactlyOnceWith(down)
    expect(reload).toHaveBeenCalledTimes(6)
  })

  it('stays quiet when the emulator goes away because the run ended', async () => {
    const onDead = vi.fn()
    let fail
    const stop = tendEmulator({ reload: () => new Promise((_, reject) => { fail = reject }), onDead, everyMs: 100, tries: 1 })
    await vi.advanceTimersByTimeAsync(100)
    stop()
    fail(new Error('socket closed'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(onDead).not.toHaveBeenCalled()
  })
})
