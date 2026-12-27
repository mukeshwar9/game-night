import { neighborsOf } from '../../src/lib/minesweeperLogic.js'

// What a player can be sure of from the numbers on show, so the Mine Race stills
// dig a safe cell and flag a real mine. `cells` holds null for a hidden cell, else
// its number (0 when clear).
export function certainCells(cells) {
  const hidden = i => cells[i] === null
  const open = cells.map((_, i) => i).filter(i => !hidden(i))
  const mines = new Set()
  for (const i of open) {
    const around = neighborsOf(i).filter(hidden)
    if (around.length === cells[i]) around.forEach(n => mines.add(n))
  }
  const safe = new Set()
  for (const i of open) {
    const around = neighborsOf(i).filter(hidden)
    if (around.filter(n => mines.has(n)).length === cells[i]) around.filter(n => !mines.has(n)).forEach(n => safe.add(n))
  }
  return { mines: [...mines], safe: [...safe] }
}
