import { useEffect, useRef, useState } from 'react'
import NumberPad from '../components/NumberPad'
import { generateQuestion } from '../lib/mathLogic'
import { sounds } from '../lib/sounds'
import { useMusicScene } from '../lib/music'
import {
  todayKey, seedFromDate, readBest, writeBest, getDailyNumber, bumpStreak, readHistory,
  msUntilNextDaily, formatCountdown, localDateLabel, weekdayInitial,
} from '../lib/daily'
import { getCurrentStreak, getBestStreak, getLast7Days, addDaysToKey, localDayKey } from '../lib/dailyStreakLogic'
import { shareResult } from '@/lib/shareCard'
import { shareUrl } from '@/lib/platform'
import { cn } from '@/lib/utils'
import useBusy from '@/hooks/useBusy'
import { toast } from 'sonner'

const DAILY_MS = 60_000

function fmtTime(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `0:${String(s).padStart(2, '0')}`
}

// ── component ────────────────────────────────────────────────────────

export default function DailyGame() {
  const date = todayKey()
  const seed = seedFromDate(date)

  const [phase, setPhase] = useState('intro')   // intro | playing | done
  const [qIndex, setQIndex] = useState(0)
  const [answer, setAnswer] = useState('')
  const [correct, setCorrect] = useState(0)
  const [wrong, setWrong] = useState(0)
  const [streak, setStreak] = useState(0)
  const [feedback, setFeedback] = useState(null) // 'right' | 'wrong' | null
  const [endTime, setEndTime] = useState(null)
  const [timeLeft, setTimeLeft] = useState(DAILY_MS)
  const [best, setBest] = useState(() => readBest(todayKey()))
  const [dayStreak, setDayStreak] = useState(0)
  const [history, setHistory] = useState(() => readHistory())
  // Re-render twice a minute so the "new puzzle in …" countdown stays current.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])

  const fbTimer = useRef(null)
  const correctRef = useRef(0)   // mirrors `correct` so the timer reads the final value
  const playedToday = best != null

  const [sharing, runShare] = useBusy()
  // The daily sprint plays Mental Math's loop; menus keep the lobby loop.
  useMusicScene(phase === 'playing' ? 'game' : null, 'math')

  const q = generateQuestion(seed, qIndex)

  const currentStreak = getCurrentStreak(history, date)
  const bestStreak = getBestStreak(history)
  // The strip holds the last seven puzzles. Its last box is today's, so the days
  // it names count back from the player's own day, like the date at the top.
  const last7 = getLast7Days(history, date).map((day, i, days) => ({
    ...day, shownDate: addDaysToKey(localDayKey(now), i + 1 - days.length),
  }))

  const start = () => {
    correctRef.current = 0
    setPhase('playing')
    setQIndex(0)
    setAnswer('')
    setCorrect(0)
    setWrong(0)
    setStreak(0)
    setFeedback(null)
    setTimeLeft(DAILY_MS)
    setEndTime(Date.now() + DAILY_MS)
  }

  const finish = () => {
    setPhase('done')
    setEndTime(null)
    const score = correctRef.current
    const prevBest = readBest(date)?.best ?? -1
    if (score > prevBest) {
      writeBest(date, score)
      // Read back the record writeBest just stamped (keeps `at` identical to
      // storage); fall back to in-memory when localStorage is unavailable.
      setBest(readBest(date) ?? { best: score })
      sounds.win()
    } else {
      setBest({ best: prevBest })
      sounds.lose()
    }
    setDayStreak(bumpStreak().count)
    setHistory(readHistory())
  }

  // Countdown ticker while playing
  useEffect(() => {
    if (phase !== 'playing' || endTime == null) return
    const id = setInterval(() => {
      const left = endTime - Date.now()
      if (left <= 0) {
        clearInterval(id)
        setTimeLeft(0)
        finish()
      } else {
        setTimeLeft(left)
      }
    }, 100)
    return () => clearInterval(id)
  }, [phase, endTime]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => clearTimeout(fbTimer.current), [])

  const flash = (kind) => {
    setFeedback(kind)
    clearTimeout(fbTimer.current)
    fbTimer.current = setTimeout(() => setFeedback(null), 350)
  }

  const submit = () => {
    if (phase !== 'playing' || !answer) return
    const isRight = parseInt(answer, 10) === q.answer
    if (isRight) {
      correctRef.current += 1
      setCorrect(c => c + 1)
      setStreak(s => s + 1)
      flash('right')
      sounds.hit(streak + 1)
    } else {
      setWrong(w => w + 1)
      setStreak(0)
      flash('wrong')
      sounds.miss()
    }
    setQIndex(i => i + 1)
    setAnswer('')
  }

  const handleKey = (key) => {
    if (phase !== 'playing') return
    if (key === 'BACKSPACE') { setAnswer(a => a.slice(0, -1)); return }
    if (key === 'ENTER') { submit(); return }
    if (/^\d$/.test(key) && answer.length < 5) setAnswer(a => a + key)
  }

  const shareDaily = () => runShare(async () => {
    const ok = await shareResult({
      gameLabel: 'DAILY CHALLENGE',
      headline: `DAILY #${getDailyNumber(date)} — ${correct} SOLVED`,
      sub: dayStreak >= 2 ? `🔥 ${dayStreak} DAY STREAK` : undefined,
      accentVar: '--c-cta',
      url: shareUrl('/daily'),
    })
    if (!ok) toast.error("COULDN'T BUILD SHARE CARD — TRY AGAIN")
  })

  // ── render ─────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-retro-bg flex flex-col items-center">
      <div className="w-full max-w-sm space-y-6 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="font-pixel text-lg text-retro-cta text-glow-cta leading-relaxed">
            DAILY PUZZLE
          </h1>
          {/* The player's local day, not the UTC puzzle key (which showed
              yesterday's date east of UTC), plus when the next one lands. */}
          <p className="font-mono text-xs text-retro-text tracking-widest">
            {localDateLabel(now)} · #{getDailyNumber(date)}
          </p>
          <p className="font-mono text-[11px] text-retro-dim">
            New puzzle in {formatCountdown(msUntilNextDaily(now))}
          </p>
        </div>

        {/* INTRO */}
        {phase === 'intro' && (
          <div className="space-y-4">
            <div className="bg-retro-card border border-retro-border rounded p-5 text-center space-y-4">
              <p className="font-pixel text-[9px] text-retro-cta">MENTAL MATH GAUNTLET</p>
              <div className="font-mono text-[12px] text-retro-dim space-y-1.5 text-left mx-auto w-fit max-w-full leading-relaxed">
                <p>● 60 seconds · solve as many as you can</p>
                <p>● Same puzzle for everyone today</p>
                <p>● One score per day — come back tomorrow</p>
              </div>
              {playedToday && (
                <div className="bg-retro-tint-cta border border-retro-cta/50 rounded px-3 py-2">
                  <p className="font-pixel text-[8px] text-retro-dim">TODAY'S BEST</p>
                  <p className="font-pixel text-2xl text-retro-win text-glow-win tabular-nums">{best.best}</p>
                </div>
              )}
              <button
                onClick={start}
                className="px-6 py-2 bg-retro-cta text-retro-bg font-pixel text-[10px] rounded hover:shadow-neon-cta press"
              >
                {playedToday ? 'PLAY AGAIN' : 'START'}
              </button>
              {playedToday && (
                <p className="font-mono text-[12px] text-retro-dim leading-relaxed">
                  Replays are just for fun. Your best is already logged.
                </p>
              )}
            </div>
          </div>
        )}

        {/* PLAYING */}
        {phase === 'playing' && (
          <div className="space-y-3">
            {/* Timer + score header */}
            <div className="flex items-center gap-2">
              <div className="bg-retro-card border border-retro-border rounded px-3 py-1.5 text-center min-w-[4.5rem]">
                <p className={cn(
                  'font-pixel text-[18px] tabular-nums leading-none',
                  timeLeft < 10_000 ? 'text-retro-p2 text-glow-p2' : 'text-retro-win',
                )}>
                  {fmtTime(timeLeft)}
                </p>
                <p className="font-pixel text-[8px] text-retro-dim mt-0.5">TIME</p>
              </div>
              <div className="flex-1 grid grid-cols-2 gap-2">
                <div className="bg-retro-card border border-retro-border rounded py-1.5 text-center">
                  <p className="font-pixel text-base text-retro-win tabular-nums">{correct}</p>
                  <p className="font-pixel text-[8px] text-retro-dim">CORRECT</p>
                </div>
                <div className="bg-retro-card border border-retro-border rounded py-1.5 text-center">
                  <p className="font-pixel text-base text-retro-p2 tabular-nums">{wrong}</p>
                  <p className="font-pixel text-[8px] text-retro-dim">WRONG</p>
                </div>
              </div>
            </div>

            {streak >= 3 && (
              <p className="font-pixel text-[9px] text-retro-cta text-center">
                🔥 {streak} IN A ROW
              </p>
            )}

            {/* Question card */}
            <div className={cn(
              'bg-retro-surface border rounded p-5 text-center space-y-3 transition-colors',
              feedback === 'right' ? 'border-retro-win' :
              feedback === 'wrong' ? 'border-retro-p2' : 'border-retro-border',
            )}>
              <p className="font-pixel text-[9px] text-retro-dim">Q{qIndex + 1}</p>
              <p className="font-pixel text-4xl text-retro-text tracking-wider">{q.text}</p>
              <p className="font-pixel text-[9px] text-retro-dim">= ?</p>
              <div className="bg-retro-deep border border-retro-border rounded px-4 py-2 min-h-[2.5rem] flex items-center justify-center">
                <p className="font-pixel text-2xl text-retro-text tabular-nums tracking-widest">
                  {answer || <span className="opacity-30">_</span>}
                </p>
              </div>
            </div>

            <NumberPad onKey={handleKey} disabled={phase !== 'playing'} />
          </div>
        )}

        {/* DONE */}
        {phase === 'done' && (
          <div className="space-y-4">
            <div className="bg-retro-card border border-retro-border rounded p-6 text-center space-y-3">
              <p className="font-pixel text-[9px] text-retro-dim">TIME'S UP!</p>
              <p className="font-pixel text-5xl text-retro-win text-glow-win tabular-nums">{correct}</p>
              <p className="font-pixel text-[8px] text-retro-dim">CORRECT IN 60s</p>
              <div className="flex justify-center gap-6 font-pixel text-[8px] pt-1">
                <span className="text-retro-win">{correct} ✓</span>
                <span className="text-retro-p2">{wrong} ✗</span>
              </div>
              {best != null && (
                <div className="bg-retro-tint-cta border border-retro-cta/50 rounded px-3 py-2 mt-1">
                  <p className="font-pixel text-[8px] text-retro-dim">TODAY'S BEST</p>
                  <p className="font-pixel text-xl text-retro-cta text-glow-cta tabular-nums">{best.best}</p>
                </div>
              )}
              {dayStreak >= 2 && (
                <p className="font-pixel text-[9px] text-retro-cta text-glow-cta">
                  🔥 {dayStreak} DAY STREAK
                </p>
              )}
            </div>

            <button
              onClick={shareDaily}
              disabled={sharing}
              className="w-full py-2.5 bg-retro-cta text-retro-bg font-pixel text-[10px] rounded hover:shadow-neon-cta transition press disabled:opacity-50"
            >
              {sharing ? 'BUILDING…' : 'SHARE RESULT'}
            </button>

            <div className="bg-retro-card border border-retro-border rounded p-3 text-center">
              <p className="font-pixel text-[9px] text-retro-cta text-glow-cta">COME BACK TOMORROW</p>
              <p className="font-pixel text-[8px] text-retro-dim mt-1.5 leading-relaxed">
                A FRESH PUZZLE DROPS EACH DAY
              </p>
            </div>

            <button
              onClick={start}
              className="w-full py-2.5 border border-retro-edge bg-retro-card text-retro-text font-pixel text-[10px] rounded hover:border-retro-p1 transition-colors press"
            >
              REPLAY (JUST FOR FUN)
            </button>
          </div>
        )}

        {/* Streak / history strip */}
        <div className="bg-retro-card border border-retro-border rounded p-3 space-y-3">
          <div className="flex justify-around text-center">
            <div>
              <p className={cn(
                'font-pixel text-base tabular-nums',
                currentStreak > 0 ? 'text-retro-cta text-glow-cta' : 'text-retro-dim',
              )}>
                {currentStreak > 0 ? `🔥 ${currentStreak}` : '0'}
              </p>
              <p className="font-pixel text-[8px] text-retro-dim mt-1">CURRENT STREAK</p>
            </div>
            <div>
              <p className="font-pixel text-base text-retro-win tabular-nums">{bestStreak}</p>
              <p className="font-pixel text-[8px] text-retro-dim mt-1">BEST STREAK</p>
            </div>
          </div>
          <div className="flex justify-center gap-1.5">
            {last7.map(day => (
              <div key={day.date} aria-current={day.date === date ? 'date' : undefined} className="flex flex-col items-center gap-1 w-8">
                {/* Score inside played days; the weekday initial underneath. */}
                <div
                  className={cn(
                    'w-7 h-7 rounded-sm border flex items-center justify-center font-pixel text-[8px] tabular-nums',
                    day.played ? 'bg-retro-win border-retro-win text-retro-bg' : 'border-retro-border',
                    day.date === date && 'ring-1 ring-retro-cta ring-offset-1 ring-offset-retro-card',
                  )}
                  title={day.played ? `${day.shownDate}: ${day.score}` : day.shownDate}
                >
                  {day.played ? day.score : ''}
                </div>
                <p className={cn('font-pixel text-[8px] leading-none', day.date === date ? 'text-retro-cta' : 'text-retro-dim')}>
                  {weekdayInitial(day.shownDate)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
