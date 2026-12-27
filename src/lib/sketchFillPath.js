// A bucket fill stores up to 4096 grid cells. Drawn as one path of row runs it
// is one DOM node instead of one per cell.

/** Flat [gx0,gy0,gx1,gy1,...] cells -> SVG path data in viewBox units. */
export function fillRunsPath(cells, scale) {
  const rows = new Map()
  for (let i = 0; i + 1 < cells.length; i += 2) {
    const row = rows.get(cells[i + 1])
    if (row) row.push(cells[i])
    else rows.set(cells[i + 1], [cells[i]])
  }
  let d = ''
  for (const [y, xs] of rows) {
    xs.sort((a, b) => a - b)
    let start = xs[0]
    for (let i = 1; i <= xs.length; i++) {
      if (xs[i] === xs[i - 1] + 1) continue
      const width = (xs[i - 1] - start + 1) * scale
      d += `M${start * scale} ${y * scale}h${width}v${scale}h${-width}z`
      start = xs[i]
    }
  }
  return d
}
