// The ground colour each game owns. Two games of one catalogue category never
// get close colours (gameArtPoster.test.js measures it), so a list row is told
// apart by colour before its subject is read. A colour changes here only.
import { rgb } from './posterKit'

const triplets = {
  // board
  tictactoe: '18 181 166',
  onitama: '196 52 40',
  connectfour: '24 32 110',
  dotsandboxes: '255 138 42', sos: '255 204 51', arrows: '124 92 232', gomokuswap: '246 176 76',
  reversi: '15 143 106', chainreaction: '84 18 112', blockade: '34 70 60',
  faceoff: '255 190 160', battleship: '20 100 200', mancala: '184 104 32',
  checkers: '138 28 60', hunch: '196 224 186',
  // reflex
  animalstack: '255 204 51', pong: '118 34 128', airhockey: '176 232 255', snake: '16 48 31',
  chopchop: '31 155 209', tron: '18 12 42', lazysusan: '99 217 164', bonkbuggies: '155 212 46',
  darts: '88 196 246', wirecrossed: '104 92 20', reaction: '226 36 52', aim: '0 116 138',
  firstcut: '255 170 196', bamboozle: '134 146 158', sidekick: '246 112 36', pulprush: '48 138 56',
  typing: '46 62 148', math: '18 72 48', updraft: '222 214 255', paint: '255 236 200',
  pacmac: '40 34 170', minesweeper: '204 160 88', puckrush: '150 88 40', stickyfingers: '98 40 176',
  quiver: '116 18 36', fenderbender: '76 74 80', artillery: '255 150 110', birdseye: '0 164 172',
  archery: '214 36 122', minigolf: '96 196 84',
  // memory
  simon: '44 40 60',
  pairs: '232 74 104',
  // word
  wordduel: '255 90 79', hangwoman: '36 40 100',
  converge: '255 130 180', wordhunt: '13 107 120', password: '30 36 48',
  anagrams: '110 200 240',
  // dice and bluff
  dice: '140 125 255', yacht: '20 120 70',
  // party
  herd: '130 210 90', trivia: '106 61 240', sketch: '255 95 162', codewords: '59 31 79',
  justone: '255 171 26', wavelength: '46 46 150', fibbage: '176 24 159', spyfair: '228 87 46',
  headsup: '10 165 201', chameleon: '34 181 115',
}

export const GROUNDS = Object.fromEntries(Object.entries(triplets).map(([type, t]) => [type, rgb(t)]))
