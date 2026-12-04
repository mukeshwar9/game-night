import { useSyncExternalStore } from 'react'
import { FLAKE, PRESENT, SNOWMAN, STOCKING, TREE, artSize, pixelRuns } from '../lib/pixelArt'
import { getFestiveSeats, subscribeFestiveSeats } from '../lib/festiveSeats'

// COSY JUMPER's side scenery for wide screens (a TV, a desktop window): the page column leaves wide
// margins, so each side gets knitted pixel art. Left: a hung rope of stockings (one per party
// seat in the colour of that seat, an empty hook for an open seat) over a tree and presents; right: the
// second pair of seats over a snowman. Outside a party room the stockings are unnamed. Static
// art, pointer-events none, hidden below 1500 px (index.css .christmas-backdrop); colours are
// the theme tokens, so a theme change needs nothing here.

const FILL = {
  c: 'rgb(var(--c-knit-cream))', w: 'rgb(var(--c-knit-cream))', t: 'rgb(var(--c-knit-red))', r: 'rgb(var(--c-knit-red))',
  g: 'rgb(var(--c-win))', d: 'rgb(var(--c-knit-green))', b: 'rgb(var(--c-knit-gold))', y: 'rgb(var(--c-knit-gold))',
  h: 'rgb(var(--c-knit-red))', k: 'rgb(var(--c-deep))', o: 'rgb(var(--c-danger))',
}

function Art({ rows, fills = FILL, scale, className, style }) {
  const { w, h } = artSize(rows)
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w * scale} height={h * scale} shapeRendering="crispEdges" className={className} style={style} aria-hidden="true">
      {pixelRuns(rows).map((r) => <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} style={{ fill: fills[r.ch] }} />)}
    </svg>
  )
}

function Stocking({ seat, name, open }) {
  const colour = `rgb(var(--c-p${seat}))`
  return (
    <div className="christmas-hang">
      <span className="christmas-string" />
      {open
        ? <span className="christmas-hook font-pixel text-retro-dim">+</span>
        : <Art rows={STOCKING} scale={7} fills={{ ...FILL, s: colour, w: 'rgb(var(--c-knit-cream))' }} />}
      <span className="font-pixel christmas-name" style={{ color: open ? undefined : colour }}>{open ? `P${seat}` : name || `P${seat}`}</span>
    </div>
  )
}

function Side({ seats, children }) {
  return (
    <div className="christmas-side">
      <svg className="christmas-rope" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true"><path d="M0 2 Q50 14 100 2" fill="none" strokeWidth="1.4" vectorEffect="non-scaling-stroke" /></svg>
      <div className="christmas-row">{seats}</div>
      {children}
    </div>
  )
}

export default function ChristmasScene() {
  const seated = useSyncExternalStore(subscribeFestiveSeats, getFestiveSeats, () => null)
  // In a room: a stocking per seated player and an open hook for each empty seat; elsewhere, four unnamed.
  const stockings = [1, 2, 3, 4].map((seat) => {
    const found = seated?.find((s) => s.seat === seat)
    return <Stocking key={seat} seat={seat} name={found?.name} open={seated ? !found : false} />
  })
  return (
    <div className="christmas-backdrop" aria-hidden="true" data-testid="christmas-scene">
      <Side seats={stockings.slice(0, 2)}>
        <Art rows={FLAKE} scale={8} className="christmas-flake" style={{ opacity: 0.5 }} />
        <div className="christmas-ground"><Art rows={PRESENT} scale={5} /><Art rows={TREE} scale={10} /></div>
      </Side>
      <Side seats={stockings.slice(2)}>
        <Art rows={FLAKE} scale={8} className="christmas-flake" style={{ opacity: 0.5 }} />
        <div className="christmas-ground"><Art rows={SNOWMAN} scale={10} /><Art rows={PRESENT} scale={5} fills={{ ...FILL, r: 'rgb(var(--c-knit-green))' }} /></div>
      </Side>
    </div>
  )
}
