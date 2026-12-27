import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fb = vi.hoisted(() => ({ set: vi.fn(), letGo: vi.fn(), onValue: vi.fn() }))
vi.mock('firebase/database', () => ({ ref: (_db, path) => path, set: fb.set, onValue: fb.onValue }))
vi.mock('./firebase', () => ({ db: {} }))
import { saveNewRoom } from './holdRoom'

// Intent: the room page opens from the room just written, without downloading it again.
describe('saveNewRoom', () => {
  beforeEach(() => { vi.useFakeTimers(); fb.onValue.mockReturnValue(fb.letGo); fb.letGo.mockClear() })
  afterEach(() => { vi.useRealTimers() })

  it('listens before the server has answered, and lets go after 15 seconds', () => {
    fb.set.mockReturnValue(new Promise(() => {}))
    saveNewRoom('AB12CD', { gameType: 'tictactoe' })
    expect(fb.onValue).toHaveBeenCalledWith('games/AB12CD', expect.any(Function), expect.any(Function))
    vi.advanceTimersByTime(14_999); expect(fb.letGo).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1); expect(fb.letGo).toHaveBeenCalledTimes(1)
  })
  it('rejects when the server refuses the room', async () => {
    fb.set.mockReturnValue(Promise.reject(new Error('PERMISSION_DENIED')))
    await expect(saveNewRoom('AB12CD', {})).rejects.toThrow('PERMISSION_DENIED')
  })
})
