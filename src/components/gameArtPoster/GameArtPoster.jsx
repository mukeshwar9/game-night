// The POP POSTER look: an inline SVG drawing per game, moving gently while it is
// on screen. A small picture holds still, since its motion cannot be read and a
// list would run dozens of loops.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { observeInView } from '../../lib/inView'
import { renderPoster } from './renderPoster'
import './poster.css'

const STILL_UP_TO_PX = 48

export default function GameArtPoster({ type, className }) {
  const ref = useRef(null)
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const markup = useMemo(() => ({ __html: renderPoster(type, id) }), [type, id])
  const [view, setView] = useState({ live: false, still: true })

  useEffect(() => {
    // Held here: React empties the ref before this effect's cleanup runs, and the
    // observer can still call in between.
    const el = ref.current
    return observeInView(el, (live) => setView({ live, still: el.clientWidth <= STILL_UP_TO_PX }))
  }, [])

  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-game-art={type}
      data-live={view.live ? '1' : '0'}
      data-still={view.still ? '' : undefined}
      className={`poster-art block overflow-hidden ${className || ''}`}
    >
      <svg
        viewBox="0 0 160 160"
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
        className="block w-full h-full"
        dangerouslySetInnerHTML={markup}
      />
    </span>
  )
}
