// Every POP POSTER drawing, one builder per game.
import board from './scenes/board'
import party from './scenes/party'
import reflex from './scenes/reflex'
import words from './scenes/words'
import strategy from './scenes/strategy'
import arcade from './scenes/arcade'
import puzzles from './scenes/puzzles'

export const POSTER_SCENES = { ...board, ...party, ...reflex, ...words, ...strategy, ...arcade, ...puzzles }
