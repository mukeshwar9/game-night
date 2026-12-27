// One POP POSTER tile as the markup inside a 160×160 <svg>. `id` keeps the
// pattern ids of two tiles of one game apart.
import { GROUNDS } from './grounds'
import { composePoster } from './posterKit'
import { POSTER_SCENES } from './scenes'

export function renderPoster(type, id) {
  const scene = POSTER_SCENES[type]
  return scene ? composePoster({ bg: GROUNDS[type], ...scene(id) }) : ''
}
