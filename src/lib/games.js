import { ROW_ROW } from './features'
import { lazyWithRetry, importWithRetry } from './lazyWithRetry'
// ChimpBoard is used only from ChimpGame (custom component), not directly via registry
import {
  TicTacToeIcon, ConnectFourIcon, HangwomanIcon, DotsAndBoxesIcon, SosIcon,
  SimonIcon, ChimpIcon, NumberMemoryIcon, VisualMemoryIcon, ReactionIcon, AimIcon, PulpIcon,
  TypingIcon, MathIcon,
  GomokuIcon, ReversiIcon, OrderChaosIcon, DiceIcon, TwoTruthsIcon, BluffIcon,
  WavelengthIcon, FibbageIcon, SpyfairIcon, PongIcon, SnakeIcon,
  TronIcon, SumoIcon, SpaceDuelIcon, ChainReactionIcon,
  WordDuelIcon, WordCoopIcon, WordRaceIcon, BlockadeIcon, PairsIcon, WordHuntIcon, PaintIcon, SketchIcon,
  PasswordIcon, AnagramsIcon, ArrowsIcon, UpdraftIcon,
  PacmacIcon, HexIcon, MinesIcon, HerdIcon, TriviaIcon, BattleshipIcon,
  MancalaIcon, CheckersIcon, AirHockeyIcon, PuckRushIcon, FenderBenderIcon, BonkBuggiesIcon, SideKickIcon, DustKickIcon, YachtIcon, FaceOffIcon, ChopChopIcon, DartsIcon, StickyFingersIcon, QuiverIcon, LazySusanIcon, BamboozleIcon, FirstCutIcon, ArtilleryIcon, ArcheryIcon,
  SimIcon, ChompIcon, BreakthroughIcon, AtaxxIcon, KamisadoIcon,
  OnitamaIcon, QuartoIcon, SantoriniIcon, LoaIcon, YavalathIcon,
  HeadsUpIcon, ChameleonIcon,
} from '../components/GameIcons'
import { LanternsIcon, DockingIcon } from '../components/GameIcons'
import { CodeWordsIcon, JustOneIcon } from '../components/GameIcons'
import { HunchIcon, ConvergeIcon } from '../components/GameIcons'
import {
  VerbalMemoryIcon, NBackIcon, CupShuffleIcon, WhatChangedIcon, KimsGameIcon, NameTagsIcon, SplitSignalIcon,
} from '../components/GameIcons'
import { WireCrossedIcon, AnimalStackIcon, MinigolfIcon, BirdseyeIcon, PartyIcon } from '../components/GameIcons'
import { DISC_LAND_MS } from './motion'

// Board and page components load on demand: the registry sits in the entry
// chunk (Home renders the picker from it), so eager imports here would pull
// every game's UI into the first download. lazyWithRetry reloads once when
// a chunk from an older deploy is gone.
const Board = lazyWithRetry(() => import('../components/Board'))
const ConnectFourBoard = lazyWithRetry(() => import('../components/ConnectFourBoard'))
const DotsAndBoxesBoard = lazyWithRetry(() => import('../components/DotsAndBoxesBoard'))
const SosBoard = lazyWithRetry(() => import('../components/SosBoard'))
const SimonBoard = lazyWithRetry(() => import('../components/SimonBoard'))
const VisualMemoryBoard = lazyWithRetry(() => import('../components/VisualMemoryBoard'))
const BlockadeBoard = lazyWithRetry(() => import('../components/BlockadeBoard'))
const SimBoard = lazyWithRetry(() => import('../components/SimBoard'))
const ChompBoard = lazyWithRetry(() => import('../components/ChompBoard'))
const BreakthroughBoard = lazyWithRetry(() => import('../components/BreakthroughBoard'))
const AtaxxBoard = lazyWithRetry(() => import('../components/AtaxxBoard'))
const KamisadoBoard = lazyWithRetry(() => import('../components/KamisadoBoard'))
const OnitamaBoard = lazyWithRetry(() => import('../components/OnitamaBoard'))
const QuartoBoard = lazyWithRetry(() => import('../components/QuartoBoard'))
const SantoriniBoard = lazyWithRetry(() => import('../components/SantoriniBoard'))
const LoaBoard = lazyWithRetry(() => import('../components/LoaBoard'))
const YavalathBoard = lazyWithRetry(() => import('../components/YavalathBoard'))
const UltimateTttBoard = lazyWithRetry(() => import('../components/UltimateTttBoard'))
const GomokuBoard = lazyWithRetry(() => import('../components/GomokuBoard'))
const ReversiBoard = lazyWithRetry(() => import('../components/ReversiBoard'))
const OrderChaosBoard = lazyWithRetry(() => import('../components/OrderChaosBoard'))
const ChainReactionBoard = lazyWithRetry(() => import('../components/ChainReactionBoard'))
const DiceBoard = lazyWithRetry(() => import('../components/DiceBoard'))
const PairsBoard = lazyWithRetry(() => import('../components/PairsBoard'))
const MancalaBoard = lazyWithRetry(() => import('../components/MancalaBoard'))
const HexBoard = lazyWithRetry(() => import('../components/HexBoard'))

// Per-game setup loads on demand too. A registry entry holds what the catalogue
// and the room shell read before a game opens (names, icons, player counts,
// flags, lazy components). Anything that needs the game's logic module — the
// move hooks (getMoveIndex, getWinner, applyMove, boardProps, rollFace,
// roomEffect), startRound / nextRound / resultMargin / chatLocked, boardSize
// and the starting state (`fresh(previous)`, spread over FIELD_NULLS by
// freshGameState) — lives in src/lib/gameSetup/ behind the entry's `setup`
// loader, so those modules (and decks like Wavelength's) stay out of the first
// download. loadGameSetup(type) fetches a game's setup once and merges it into
// its registry entry; until then those fields are absent, so every caller that
// reads them or calls freshGameState awaits loadGameSetup first (useGameSetup /
// GameSetupGate in React).
const setupLoads = new Map() // type -> Promise<config>, failed ones kept
const setupFailed = new Set()
const setupReady = new Set()
const setupListeners = new Set()

/**
 * The load of `type`'s setup that a render waits on: started once, and kept when
 * it fails, so rendering again throws the same error to the error boundary
 * instead of asking for the file over and over.
 */
export function gameSetupLoad(type) {
  const cfg = getGameConfig(type)
  if (!cfg.setup || setupReady.has(cfg.type)) return Promise.resolve(cfg)
  let load = setupLoads.get(cfg.type)
  if (!load) {
    load = importWithRetry(cfg.setup).then((mod) => {
      const setup = mod.default[cfg.type]
      if (!setup) throw new Error(`gameSetup has no entry for ${cfg.type}`)
      Object.assign(cfg, setup)
      setupReady.add(cfg.type)
      setupListeners.forEach((listener) => listener())
      return cfg
    })
    load.catch(() => setupFailed.add(cfg.type))
    setupLoads.set(cfg.type, load)
  }
  return load
}

/**
 * Fetches `type`'s setup (once) and resolves to its full registry entry. For an
 * action about to build state: a load that failed earlier is tried again.
 */
export function loadGameSetup(type) {
  const cfg = getGameConfig(type)
  if (setupFailed.delete(cfg.type)) setupLoads.delete(cfg.type)
  return gameSetupLoad(cfg.type)
}

/** Calls `listener` each time a setup finishes loading; returns the unsubscribe. */
export function onGameSetupLoaded(listener) {
  setupListeners.add(listener)
  return () => { setupListeners.delete(listener) }
}

/** Whether `type`'s registry entry is complete (its setup loaded, or none needed). */
export function isGameSetupLoaded(type) {
  const cfg = getGameConfig(type)
  return !cfg.setup || setupReady.has(cfg.type)
}

// Per entry: `hidden` leaves a game out of every list of games, while its links,
// running rooms, results and stats still resolve it. `variantOf` folds a game
// into another's card, reached through that card's modes.
export const GAME_TYPES = [
  {
    type: 'tictactoe', label: 'TIC TAC TOE',
    desc: 'three in a row wins', Icon: TicTacToeIcon,
    badge: null, maxWidth: 'max-w-sm',
    category: 'board',
    durationMin: 1, tags: ['quick', 'thinky'], solo: true,
    classicLabel: '3×3',
    classicBlurb: 'Three in a row on a 3×3. The original.',
    BoardComponent: Board,
    focus: true,
    setup: () => import('./gameSetup/tictactoe'),
  },
  {
    type: 'sim', label: 'SIM',
    hidden: true,
    desc: "color an edge, don't close a triangle", Icon: SimIcon,
    badge: 'SIM', maxWidth: 'max-w-sm',
    category: 'board',
    addedAt: '2026-09-17',
    durationMin: 3, tags: ['quick', 'thinky'], solo: true,
    BoardComponent: SimBoard,
    focus: true,
    setup: () => import('./gameSetup/sim'),
  },
  {
    type: 'chomp', label: 'CHOMP',
    hidden: true,
    desc: 'eat the bar, dodge the poison', Icon: ChompIcon,
    badge: 'CH', maxWidth: 'max-w-sm',
    category: 'board',
    addedAt: '2026-09-17',
    durationMin: 4, tags: ['quick', 'thinky'], solo: true,
    BoardComponent: ChompBoard,
    focus: true,
    setup: () => import('./gameSetup/chomp'),
  },
  {
    type: 'breakthrough', label: 'BREAKTHROUGH',
    hidden: true,
    desc: 'race a pawn to the far row', Icon: BreakthroughIcon,
    badge: 'BT', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-09-17',
    durationMin: 8, tags: ['thinky'], solo: true,
    BoardComponent: BreakthroughBoard,
    focus: true,
    setup: () => import('./gameSetup/breakthrough'),
  },
  {
    type: 'ataxx', label: 'ATAXX',
    hidden: true,
    desc: 'clone, jump, convert the neighborhood', Icon: AtaxxIcon,
    badge: 'AX', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-09-17',
    durationMin: 6, tags: ['thinky'], solo: true,
    BoardComponent: AtaxxBoard,
    focus: true,
    setup: () => import('./gameSetup/ataxx'),
  },
  {
    type: 'kamisado', label: 'KAMISADO',
    hidden: true,
    desc: 'your landing picks their tower', Icon: KamisadoIcon,
    badge: 'KM', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-09-17',
    durationMin: 10, tags: ['thinky'], solo: true,
    BoardComponent: KamisadoBoard,
    focus: true,
    setup: () => import('./gameSetup/kamisado'),
  },
  {
    type: 'onitama', label: 'ONITAMA',
    desc: 'the way of the master — your card becomes their move', Icon: OnitamaIcon,
    badge: 'ON', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-09-17',
    durationMin: 15, tags: ['thinky'], solo: true,
    BoardComponent: OnitamaBoard,
    focus: true,
    setup: () => import('./gameSetup/onitama'),
  },
  {
    type: 'quarto', label: 'QUARTO',
    hidden: true,
    desc: 'place the piece you are given, give the next', Icon: QuartoIcon,
    badge: 'QT', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-09-17',
    durationMin: 15, tags: ['thinky'], solo: true,
    BoardComponent: QuartoBoard,
    focus: true,
    setup: () => import('./gameSetup/quarto'),
  },
  {
    type: 'santorini', label: 'SANTORINI',
    hidden: true,
    desc: 'climb the island, build their grave', Icon: SantoriniIcon,
    badge: 'SA', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-09-17',
    durationMin: 12, tags: ['thinky'], solo: true,
    BoardComponent: SantoriniBoard,
    focus: true,
    setup: () => import('./gameSetup/santorini'),
  },
  {
    type: 'loa', label: 'LINES OF ACTION',
    hidden: true,
    desc: 'move as far as the line is crowded, unite all', Icon: LoaIcon,
    badge: 'LOA', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-09-17',
    durationMin: 15, tags: ['thinky'], solo: true,
    BoardComponent: LoaBoard,
    focus: true,
    setup: () => import('./gameSetup/loa'),
  },
  {
    type: 'yavalath', label: 'YAVALATH',
    hidden: true,
    desc: 'four in a row wins — three in a row loses', Icon: YavalathIcon,
    badge: 'YV', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-09-17',
    durationMin: 10, tags: ['thinky'], solo: true,
    BoardComponent: YavalathBoard,
    focus: true,
    setup: () => import('./gameSetup/yavalath'),
  },
  {
    type: 'ultimatettt', label: 'ULTIMATE TTT',
    desc: 'outsmart across nine boards', Icon: TicTacToeIcon,
    badge: 'U3', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-07-04',
    durationMin: 6, tags: ['thinky'], solo: true,
    variantOf: 'tictactoe', variantLabel: 'ULTIMATE',
    variantBlurb: 'Nine tic-tac-toes in one. Your move sends your rival to the matching board. Win 3 boards in a row.',
    BoardComponent: UltimateTttBoard,
    focus: true,
    setup: () => import('./gameSetup/ultimatettt'),
  },
  {
    type: 'tictactoe4', label: 'TTT 4×4', desc: 'four in a row on 4×4',
    hidden: true,
    Icon: TicTacToeIcon, badge: 'TT4', maxWidth: 'max-w-sm',
    category: 'board', addedAt: '2026-08-15',
    durationMin: 3, tags: ['quick', 'thinky'], solo: true,
    variantOf: 'tictactoe', variantLabel: '4×4',
    variantBlurb: '16 cells. Four in a row wins. Three does not.',
    BoardComponent: Board,
    focus: true,
    setup: () => import('./gameSetup/tictactoe'),
  },
  {
    type: 'connectfour', label: 'CONNECT FOUR',
    desc: 'four in a row wins', Icon: ConnectFourIcon,
    badge: 'C4', maxWidth: 'max-w-md',
    category: 'board',
    durationMin: 4, tags: ['thinky'], solo: true,
    classicLabel: '7×6',
    classicBlurb: 'The classic board. Four in a row wins.',
    BoardComponent: ConnectFourBoard,
    focus: true,
    landMs: DISC_LAND_MS,
    setup: () => import('./gameSetup/connectFour'),
  },
  {
    type: 'connectfour5', label: 'C4 FIVE', desc: 'five in a row on 9×7',
    hidden: true,
    Icon: ConnectFourIcon, badge: 'C5', maxWidth: 'max-w-lg',
    category: 'board', addedAt: '2026-08-15',
    durationMin: 5, tags: ['thinky'], solo: true,
    variantOf: 'connectfour', variantLabel: '9×7 · 5',
    variantBlurb: '9×7 grid. Five in a row wins. Four does not.',
    BoardComponent: ConnectFourBoard,
    focus: true,
    landMs: DISC_LAND_MS,
    setup: () => import('./gameSetup/connectFour'),
  },
  {
    type: 'connectfourpop', label: 'C4 POP OUT',
    desc: 'connect four, then pop', Icon: ConnectFourIcon,
    badge: 'C4P', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-07-04',
    durationMin: 5, tags: ['thinky'], solo: true,
    variantOf: 'connectfour', variantLabel: 'POP OUT',
    variantBlurb: 'Classic Connect Four, but on your turn you can pop one of your own bottom discs out — the whole column slides down.',
    BoardComponent: ConnectFourBoard,
    focus: true,
    landMs: DISC_LAND_MS,
    setup: () => import('./gameSetup/connectFour'),
  },
  {
    type: 'hangwoman', label: 'HANGWOMAN',
    desc: 'guess the hidden word', Icon: HangwomanIcon,
    badge: 'HW', maxWidth: 'max-w-sm',
    category: 'word',
    durationMin: 3, tags: ['quick', 'thinky'], solo: true,
    custom: true, matchTarget: 3, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/HangmanGame')),
  },
  {
    type: 'dotsandboxes', label: 'DOTS & BOXES',
    desc: 'claim the most boxes', Icon: DotsAndBoxesIcon,
    badge: 'DB', maxWidth: 'max-w-md',
    category: 'board',
    durationMin: 8, tags: ['thinky'], solo: true,
    classicLabel: '6×6',
    classicBlurb: '36 boxes on a 6×6 grid. First to 19 clinches.',
    BoardComponent: DotsAndBoxesBoard,
    focus: true,
    setup: () => import('./gameSetup/dotsAndBoxes'),
  },
  {
    type: 'dotsandboxes4', label: 'DOTS & BOXES 4×4',
    desc: 'classic 4×4 boxes', Icon: DotsAndBoxesIcon,
    badge: 'DB4', maxWidth: 'max-w-sm',
    category: 'board',
    durationMin: 5, tags: ['quick', 'thinky'], solo: true,
    variantOf: 'dotsandboxes', variantLabel: '4×4',
    variantBlurb: '16 boxes. First to 9 clinches. Bigger taps on a phone.',
    BoardComponent: DotsAndBoxesBoard,
    focus: true,
    setup: () => import('./gameSetup/dotsAndBoxes'),
  },
  {
    type: 'sos', label: 'SOS',
    desc: 'spell the most S-O-S', Icon: SosIcon,
    badge: 'SOS', maxWidth: 'max-w-sm',
    category: 'board',
    durationMin: 10, tags: ['thinky'], solo: true,
    BoardComponent: SosBoard,
    focus: true,
    setup: () => import('./gameSetup/sos'),
  },
  {
    type: 'simon', label: 'SIMON',
    // One card for the eight memory games folded under it: tapping it asks which.
    cardLabel: 'MEMORY', cardDesc: 'patterns, numbers and faces', holdsFolds: true, askMode: true,
    classicLabel: 'SIMON', classicBlurb: 'Repeat the growing pattern.',
    desc: 'repeat the growing pattern', Icon: SimonIcon,
    badge: 'SQ', maxWidth: 'max-w-xs',
    category: 'memory',
    durationMin: 3, tags: ['quick', 'thinky'], solo: true,
    // A solo run (beat your best), not a CPU opponent: the options sheet, the /solo
    // header and the tab title say so instead of "vs AI".
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Beat your best run. No waiting.',
    BoardComponent: SimonBoard,
    focus: true,
    // SimonBoard plays each pad's own tone on tap; the generic move blip on top
    // of it made every press sound twice.
    quietMoves: true,
    // Pass-and-play hides the board until the next player taps ready (BotBoardDemo).
    handoffGate: true,
    setup: () => import('./gameSetup/simon'),
  },
  {
    type: 'chimp', label: 'CHIMP TEST',
    variantOf: 'simon', variantLabel: 'CHIMP TEST',
    variantBlurb: 'Recall numbered tiles fast.',
    desc: 'recall numbered tiles fast', Icon: ChimpIcon,
    badge: 'CT', maxWidth: 'max-w-sm',
    category: 'memory',
    durationMin: 2, tags: ['quick', 'thinky'], solo: true,
    // A solo run (beat your best), not a CPU opponent: the options sheet, the /solo
    // header and the tab title say so instead of "vs AI".
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Beat your best run. No waiting.',
    custom: true, simultaneous: true,
    Page: lazyWithRetry(() => import('../pages/ChimpGame')),
    setup: () => import('./gameSetup/chimp'),
  },
  {
    type: 'numbermemory', label: 'NUMBER MEMORY',
    variantOf: 'simon', variantLabel: 'NUMBER MEMORY',
    variantBlurb: 'Memorize the growing number.',
    desc: 'memorize the growing number', Icon: NumberMemoryIcon,
    badge: 'NM', maxWidth: 'max-w-xs',
    category: 'memory',
    durationMin: 2, tags: ['quick', 'thinky'], solo: true,
    // A solo run (beat your best), not a CPU opponent: the options sheet, the /solo
    // header and the tab title say so instead of "vs AI".
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Beat your best run. No waiting.',
    custom: true, simultaneous: true,
    Page: lazyWithRetry(() => import('../pages/NumberMemoryGame')),
    setup: () => import('./gameSetup/numberMemory'),
  },
  {
    type: 'reaction', label: 'REACTION TIME',
    desc: 'fastest reflexes win', Icon: ReactionIcon,
    badge: 'RT', maxWidth: 'max-w-xs',
    category: 'reflex',
    durationMin: 1, tags: ['quick', 'skill'], solo: true,
    // N-player race (raceLogic.js / RaceShell): a party room of 2–8 racers.
    custom: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/ReactionGame')),
  },
  {
    type: 'aim', label: 'AIM TRAINER',
    desc: 'click targets fast', Icon: AimIcon,
    badge: 'AT', maxWidth: 'max-w-sm',
    category: 'reflex',
    durationMin: 2, tags: ['quick', 'skill'], solo: true,
    custom: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/AimTrainerGame')),
  },
  {
    // ROW_ROW (features.js) turns the crates into ROW ROW's river; the id stays
    // 'chopchop' so records, stats, open rooms and /solo/chopchop carry over.
    type: 'chopchop', label: ROW_ROW ? 'ROW ROW' : 'CHOP CHOP',
    desc: ROW_ROW ? 'paddle upriver, dodge the booms (was CHOP CHOP)' : 'knock out crates, dodge the beams', Icon: ChopChopIcon,
    badge: ROW_ROW ? 'RR' : 'CC', maxWidth: ROW_ROW ? 'max-w-2xl' : 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-10-10',
    durationMin: 1, tags: ['quick', 'frantic', 'skill'], solo: true,
    // N-player race on one shared seeded stack (chopLogic.js / RaceShell).
    custom: true, focusPage: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/ChopChopGame')),
  },
  {
    type: 'firstcut', label: 'FIRST CUT',
    desc: 'cut the fruit, leave the lookalikes', Icon: FirstCutIcon,
    badge: 'FC', maxWidth: 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-10-10',
    durationMin: 3, tags: ['quick', 'frantic', 'skill', 'party'], solo: true,
    // Everyone watches one plate and swings a katana at the fruit, not the
    // lookalikes (firstCutLogic.js). Online it is an N-player race on RaceShell:
    // every client plays the same seeded timetable and reports its own cut times.
    // LocalPage: /local/firstcut puts 2-4 players round one phone.
    custom: true, focusPage: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 8, localMaxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/FirstCutGame')),
    localBlurb: 'ONE PHONE · EVERYONE CUTS AT ONCE',
    LocalPage: lazyWithRetry(() => import('../pages/FirstCutDemo').then(m => ({ default: m.FirstCutLocal }))),
  },
  {
    type: 'bamboozle', label: 'BAMBOOZLE',
    desc: 'hide behind the boulders, dodge the poles', Icon: BamboozleIcon,
    badge: 'BZ', maxWidth: 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-10-10',
    durationMin: 3, tags: ['quick', 'frantic', 'party'], solo: true,
    // N-player survival race on one shared seeded garden (bamboozleLogic.js /
    // RaceShell): every phone runs only its own dodger, the others show as
    // ghosts. /solo/bamboozle is you against 1-3 bots; /local/bamboozle is 2-4
    // people on one phone (LocalPage), with the GRAB twist that needs contact.
    custom: true, focusPage: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 8, localMaxPlayers: 4,
    soloLabel: 'VS CPU', soloBadge: '1P', soloBlurb: 'You against one to three bots in the garden.',
    Page: lazyWithRetry(() => import('../pages/BamboozleGame')),
    LocalPage: lazyWithRetry(() => import('../pages/BamboozleDemo').then(m => ({ default: m.BamboozleLocal }))),
  },
  {
    type: 'sidekick', label: 'SIDE KICK',
    holdsFolds: true,
    classicLabel: 'SIDE KICK', classicBlurb: 'Race bikes and kick rivals off the road.',
    desc: 'race bikes · kick rivals off the road', Icon: SideKickIcon,
    badge: 'SK', maxWidth: 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-10-10',
    durationMin: 6, tags: ['skill', 'frantic', 'party'], solo: true,
    // N-player race (sideKickLogic.js / RaceShell): 2-4 riders, bots in empty seats,
    // a three-race cup on 3/2/1/0 points. Each phone sims its own bike; rivals are
    // ghosts from ~10 Hz reports under `round/stats`. /solo/sidekick is one rider
    // against three bots. One phone is not offered: the chase view needs the whole screen.
    custom: true, focusPage: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/SideKickGame')),
  },
  {
    type: 'dustkick', label: 'DUST KICK',
    variantOf: 'sidekick', variantLabel: 'DUST KICK',
    variantBlurb: 'Race horses. Buck, rope and spur.',
    desc: 'race horses · buck, rope and spur', Icon: DustKickIcon,
    badge: 'DK', maxWidth: 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-10-29',
    durationMin: 6, tags: ['skill', 'frantic', 'party'], solo: true,
    // SIDE KICK's engine with the Western rules (sideKickLogic.js `dust: true`, dustKickLogic.js):
    // 2-4 riders and bots in a three-race cup (Canyon, Prairie, Town). The horse bucks to kick, hay
    // and kicks fill SPURS, a rope coil gives one lasso (`victim|L` under the thrower's `k/{n}`),
    // and Western hazards replace traffic. /solo/dustkick is one rider against three bots.
    custom: true, focusPage: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/DustKickGame')),
  },
  {
    type: 'pulprush', label: 'PULP RUSH',
    desc: 'slice the produce, dodge the rot', Icon: PulpIcon,
    badge: 'PR', maxWidth: 'max-w-sm',
    classicLabel: 'DUEL', classicBlurb: 'Same throws for everyone. Highest score wins.',
    category: 'reflex',
    addedAt: '2026-09-27',
    durationMin: 2, tags: ['quick', 'frantic', 'skill'], solo: true,
    // N-player race on one shared seeded course (pulpLogic.js / RaceShell);
    // same-device split screen + TWO-TONE co-op live on its /solo page.
    custom: true, focusPage: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/PulpRushGame')),
  },
  {
    type: 'pulpharvest', label: 'PULP HARVEST',
    desc: 'fill one basket together', Icon: PulpIcon,
    badge: 'PH', maxWidth: 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-09-27',
    variantOf: 'pulprush', variantLabel: 'CO-OP',
    variantBlurb: 'Same throws, one team basket, shared hearts.',
    durationMin: 2, tags: ['quick', 'frantic'],
    custom: true, focusPage: true, simultaneous: true, race: true, coop: true, nPlayer: true, minPlayers: 2, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/PulpHarvestGame')),
  },
  {
    type: 'typing', label: 'TYPING RACE',
    desc: 'outtype the whole room', Icon: TypingIcon,
    badge: 'TR', maxWidth: 'max-w-sm',
    category: 'reflex',
    durationMin: 2, tags: ['quick', 'skill'], solo: true,
    custom: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/TypingGame')),
  },
  {
    type: 'math', label: 'MENTAL MATH',
    desc: 'solve fastest under pressure', Icon: MathIcon,
    badge: 'MM', maxWidth: 'max-w-xs',
    category: 'reflex',
    durationMin: 2, tags: ['quick', 'skill'], solo: true,
    custom: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/MathGame')),
  },
  {
    type: 'arrows', label: 'ARROWS PUZZLE',
    lobbySetup: true, // the waiting room asks for a mode, level or length first
    desc: 'slide every arrow off the board', Icon: ArrowsIcon,
    badge: 'AR', maxWidth: 'max-w-sm',
    // Mostly a thinking puzzle (the race is the 2-player mode), so it sits with
    // the board games and gets their calmer in-game track.
    category: 'board',
    addedAt: '2026-09-19',
    durationMin: 4, tags: ['quick', 'skill'], solo: true,
    // Solo opens the ARROWS hub (campaign, endless, tutorial, races), not just
    // a bot, so the play sheet names it as such.
    soloTitle: ' — solo or 2 players', soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: '170 puzzle levels, endless boards, or race AI racers.',
    custom: true, realtime: true,
    Page: lazyWithRetry(() => import('../pages/ArrowsGame')),
    // HOW TO PLAY adds the arrow types, each with a replayable lesson.
    RulesExtra: lazyWithRetry(() => import('../components/ArrowTypes')),
    matchTarget: 2,
    hidePlayerCards: true,
    setup: () => import('./gameSetup/arrows'),
  },
  {
    type: 'arrowsparty', label: 'ARROWS PARTY',
    desc: '2–4 racers · one shared arrows board', Icon: ArrowsIcon,
    badge: 'AP', maxWidth: 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-10-16',
    variantOf: 'arrows', variantLabel: 'PARTY',
    variantBlurb: 'Two to four racers on one shared board, a zone each, a cup of rounds.',
    durationMin: 6, tags: ['skill', 'frantic', 'party'],
    // N-player race (arrowsPartyLogic.js / RaceShell): one seeded puzzle per
    // racer drawn on a shared picture, your zone at the bottom. Only clear
    // events travel (`round/stats/{round}/{uid}/g/{index}`); the cup is 3 / 5 / 7
    // rounds on 3 / 2 / 1 / 0 points by finish order.
    custom: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/ArrowsPartyGame')),
  },
  {
    type: 'updraft', label: 'UPDRAFT',
    lobbySetup: true, // the waiting room asks for a mode, level or length first
    desc: 'race up the same sky tower', Icon: UpdraftIcon,
    badge: 'UD', maxWidth: 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-09-27',
    // Ghost race (Arrows model): both seats climb one seeded tower, each
    // simulating only its own hopper; progress rides `updraft` in Firebase.
    durationMin: 4, tags: ['quick', 'frantic', 'skill'], solo: true,
    classicLabel: 'VERSUS',
    classicBlurb: 'Race your rival up the same tower. First to 400 m wins; CHAOS pickups sabotage them.',
    custom: true, realtime: true, ownStage: true,
    Page: lazyWithRetry(() => import('../pages/UpdraftGame')),
    matchTarget: 2, // updraftConfig MATCH_TARGET (gameSetup.test.js checks)
    hidePlayerCards: true,
    setup: () => import('./gameSetup/updraft'),
  },
  {
    type: 'updraftduo', label: 'UPDRAFT CO-OP',
    desc: 'climb twin towers together', Icon: UpdraftIcon,
    badge: 'UC', maxWidth: 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-09-27',
    variantOf: 'updraft', variantLabel: 'CO-OP',
    variantBlurb: 'Twin towers: your keys open your partner\'s gates. Three shared lives, both reach 300 m to win.',
    // Co-op: both seats share the result (runs cleared credit both scores).
    durationMin: 4, tags: ['frantic', 'skill'], solo: false,
    custom: true, realtime: true, ownStage: true, coop: true, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/UpdraftCoopGame')),
    setup: () => import('./gameSetup/updraft'),
  },
  {
    type: 'pong', label: 'PONG',
    lobbySetup: true, // the waiting room asks for a mode, level or length first
    desc: 'power-ups, multi-ball & modes', Icon: PongIcon,
    badge: 'PG', maxWidth: 'max-w-md',
    category: 'reflex', hidePlayerCards: true,
    durationMin: 5, tags: ['frantic', 'skill'], solo: true,
    custom: true, realtime: true, p2p: true,
    Page: lazyWithRetry(() => import('../pages/PongGame')),
  },
  {
    type: 'snake', label: 'SNAKE BATTLE',
    desc: 'outlast the other snake', Icon: SnakeIcon,
    badge: 'SN', maxWidth: 'max-w-md',
    category: 'reflex',
    durationMin: 4, tags: ['frantic', 'skill'], solo: true,
    custom: true, realtime: true, p2p: true,
    Page: lazyWithRetry(() => import('../pages/SnakeGame')),
  },
  {
    type: 'tron', label: 'TRON',
    desc: "don't crash first", Icon: TronIcon,
    badge: 'TR', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-07-04',
    durationMin: 2, tags: ['quick', 'frantic', 'skill'], solo: true,
    custom: true, realtime: true, p2p: true,
    Page: lazyWithRetry(() => import('../pages/TronGame')),
  },
  {
    type: 'sumo', label: 'SUMO ARENA',
    hidden: true,
    desc: 'shove them off the ledge', Icon: SumoIcon,
    badge: 'SM', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-07-04',
    durationMin: 2, tags: ['quick', 'frantic', 'skill'], solo: true,
    custom: true, realtime: true, p2p: true,
    Page: lazyWithRetry(() => import('../pages/SumoGame')),
  },
  {
    type: 'spaceduel', label: 'SPACE DUEL',
    hidden: true,
    desc: "blast your rival's ship", Icon: SpaceDuelIcon,
    badge: 'SD', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-07-04',
    durationMin: 2, tags: ['quick', 'frantic', 'skill'], solo: true,
    custom: true, realtime: true, p2p: true,
    Page: lazyWithRetry(() => import('../pages/SpaceduelGame')),
  },
  {
    type: 'paint', label: 'PAINT TURF',
    desc: 'claim more turf than they do', Icon: PaintIcon,
    badge: 'PT', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-07-11',
    durationMin: 3, tags: ['quick', 'frantic', 'skill'], solo: true,
    custom: true, realtime: true, p2p: true,
    Page: lazyWithRetry(() => import('../pages/PaintGame')),
  },
  {
    type: 'pacmac', label: 'PAC MAC',
    desc: 'maze duel: out-eat them, then eat them', Icon: PacmacIcon,
    badge: 'PM', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-08-14',
    durationMin: 3, tags: ['frantic', 'skill'], solo: true,
    custom: true, realtime: true, p2p: true,
    Page: lazyWithRetry(() => import('../pages/PacmacGame')),
    hidePlayerCards: true,
  },
  {
    type: 'visualmemory', label: 'VISUAL MEMORY',
    variantOf: 'simon', variantLabel: 'VISUAL MEMORY',
    variantBlurb: 'Remember the lit tiles.',
    desc: 'remember the lit tiles', Icon: VisualMemoryIcon,
    badge: 'VM', maxWidth: 'max-w-sm',
    category: 'memory',
    durationMin: 2, tags: ['quick', 'thinky'], solo: true,
    // A solo run (beat your best), not a CPU opponent: the options sheet, the /solo
    // header and the tab title say so instead of "vs AI".
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Beat your best run. No waiting.',
    // Online: a simultaneous duel page (same pattern for both, shared reveal).
    // Pass-and-play keeps the turn-based board below (`localBoard`).
    custom: true, simultaneous: true, localBoard: true,
    Page: lazyWithRetry(() => import('../pages/VisualMemoryGame')),
    BoardComponent: VisualMemoryBoard,
    handoffGate: true,
    setup: () => import('./gameSetup/visualMemory'),
  },
  {
    type: 'gomoku', label: 'GOMOKU',
    desc: 'five in a row wins', Icon: GomokuIcon,
    badge: 'GO', maxWidth: 'max-w-md',
    category: 'board',
    durationMin: 8, tags: ['thinky'], solo: true,
    variantOf: 'gomokuswap', variantLabel: 'FREESTYLE',
    variantBlurb: 'Five in a row on 15×15. No opening rule — the first stone is a real edge.',
    BoardComponent: GomokuBoard,
    focus: true,
    setup: () => import('./gameSetup/gomoku'),
  },
  {
    type: 'gomokuswap', label: 'GOMOKU SWAP',
    desc: 'five in a row, swap rule', Icon: GomokuIcon,
    badge: 'GS', maxWidth: 'max-w-md',
    category: 'board', addedAt: '2026-09-26',
    durationMin: 8, tags: ['thinky'], solo: true,
    cardLabel: 'GOMOKU', cardDesc: 'five in a row wins', holdsFolds: true,
    classicLabel: 'SWAP',
    classicBlurb: 'After the first stone, the other player may take it as their own instead of moving — so the opener has to play fair.',
    BoardComponent: GomokuBoard,
    focus: true,
    setup: () => import('./gameSetup/gomoku'),
  },
  {
    type: 'reversi', label: 'REVERSI',
    desc: 'flip the board your way', Icon: ReversiIcon,
    badge: 'RV', maxWidth: 'max-w-sm',
    category: 'board',
    durationMin: 10, tags: ['thinky'], solo: true,
    BoardComponent: ReversiBoard,
    focus: true,
    setup: () => import('./gameSetup/reversi'),
  },
  {
    type: 'chainreaction', label: 'CHAIN REACTION',
    desc: 'trigger chain explosions', Icon: ChainReactionIcon,
    badge: 'CR', maxWidth: 'max-w-sm',
    category: 'board',
    addedAt: '2026-07-04',
    durationMin: 6, tags: ['thinky'], solo: true,
    classicLabel: '8×10',
    classicBlurb: '8 columns by 10 rows. More room for long cascades.',
    BoardComponent: ChainReactionBoard,
    focus: true,
    // M-46: the tallest non-realtime board — Game.jsx tightens the vertical
    // rhythm so board+status still fit a 667px viewport (iPhone SE).
    compactLayout: true,
    setup: () => import('./gameSetup/chainReaction'),
  },
  {
    type: 'chainreaction6', label: 'CHAIN REACTION 6×8',
    desc: 'compact chain reaction', Icon: ChainReactionIcon,
    badge: 'CR6', maxWidth: 'max-w-sm',
    category: 'board',
    addedAt: '2026-07-11',
    durationMin: 4, tags: ['quick', 'thinky'], solo: true,
    variantOf: 'chainreaction', variantLabel: '6×8',
    variantBlurb: 'The original smaller grid. Bigger cells on a phone.',
    BoardComponent: ChainReactionBoard,
    focus: true,
    setup: () => import('./gameSetup/chainReaction'),
  },
  {
    type: 'chainreaction4', label: 'CHAIN REACTION 2–4P',
    desc: '2–4 player chain explosions', Icon: ChainReactionIcon,
    badge: 'CR4', maxWidth: 'max-w-sm',
    category: 'board',
    addedAt: '2026-09-18',
    durationMin: 8, tags: ['thinky', 'party'],
    variantOf: 'chainreaction', variantLabel: '2–4 PLAYERS',
    variantBlurb: 'Up to four colours on one grid. CPU players can fill empty seats.',
    // A party too big for the duel gets this mode in the base card's place.
    standsForBase: true,
    // N-player variant: rides the uid-keyed room model (lobby → host start),
    // NOT the X/O seat flow. Colors deal by join order: X O A B → p1..p4.
    custom: true, focusPage: true, nPlayer: true, minPlayers: 2, maxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/ChainReaction4Game')),
    setup: () => import('./gameSetup/chainReaction'),
  },
  {
    type: 'blockade', label: 'BLOCKADE',
    desc: 'race across, wall them off', Icon: BlockadeIcon,
    badge: 'BK', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-07-11',
    durationMin: 10, tags: ['thinky'], solo: true,
    BoardComponent: BlockadeBoard,
    focus: true,
    // Pawn moves never touch `board` (only wall placements do), so opponent
    // moves are detected by this counter instead of the filled-cell count.
    moveCountKey: 'blockadeMoves',
    setup: () => import('./gameSetup/blockade'),
  },
  {
    type: 'orderchaos', label: 'ORDER & CHAOS',
    hidden: true,
    desc: 'order builds, chaos blocks', Icon: OrderChaosIcon,
    badge: 'OC', maxWidth: 'max-w-sm',
    category: 'board',
    durationMin: 6, tags: ['thinky'], solo: true,
    BoardComponent: OrderChaosBoard,
    focus: true,
    setup: () => import('./gameSetup/orderChaos'),
  },
  {
    type: 'dice', label: 'PIG',
    desc: 'push your luck, bank often', Icon: DiceIcon,
    badge: 'PIG', maxWidth: 'max-w-xs',
    category: 'dicebluff',
    durationMin: 5, tags: ['luck'], solo: true,
    classicLabel: 'ONE DIE',
    classicBlurb: 'Roll a 1 and the turn pot is gone. First to 100.',
    BoardComponent: DiceBoard,
    setup: () => import('./gameSetup/dice'),
  },
  {
    type: 'dice-big', label: 'PIG BIG', desc: 'two dice, snake eyes bust',
    Icon: DiceIcon, badge: 'PIG2', maxWidth: 'max-w-xs',
    category: 'dicebluff', addedAt: '2026-08-15',
    durationMin: 4, tags: ['luck'], solo: true,
    variantOf: 'dice', variantLabel: '2 DICE',
    variantBlurb: 'Two dice. Only double 1 busts. A single 1 still scores.',
    BoardComponent: DiceBoard,
    bigDice: true,
    setup: () => import('./gameSetup/dice'),
  },
  {
    type: 'hex', label: 'HEX',
    hidden: true,
    desc: 'connect your two edges', Icon: HexIcon,
    badge: 'HX', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-08-21',
    durationMin: 8, tags: ['thinky'], solo: true,
    BoardComponent: HexBoard,
    focus: true,
    setup: () => import('./gameSetup/hex'),
  },
  {
    type: 'minesweeper', label: 'MINE RACE',
    desc: 'clear the same minefield faster', Icon: MinesIcon,
    badge: 'MR', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-08-21',
    durationMin: 3, tags: ['quick', 'skill'], solo: true,
    custom: true, simultaneous: true, race: true, nPlayer: true, minPlayers: 2, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/MineRaceGame')),
  },
  {
    type: 'herd', label: 'HERD MIND',
    desc: 'match the majority answer', Icon: HerdIcon,
    badge: 'HD', maxWidth: 'max-w-sm',
    category: 'party',
    addedAt: '2026-08-21',
    durationMin: 10, tags: ['thinky'], solo: true,
    custom: true, nPlayer: true, minPlayers: 3, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/HerdGame')),
    startRound: () => ({
      round: {
        phase: 'answering',
        promptIndex: 0,
        deckSeed: Math.floor(Math.random() * 2147483647),
        answers: null,
        // Armed by the page's coordinator with server time (a host's local
        // clock here skewed every other player's countdown).
        endsAt: null,
      },
    }),
  },
  {
    type: 'trivia', label: 'TRIVIA BLITZ',
    desc: 'fast answers score more', Icon: TriviaIcon,
    badge: 'TQ', maxWidth: 'max-w-sm',
    category: 'party',
    addedAt: '2026-08-21',
    durationMin: 6, tags: ['quick', 'thinky'], solo: true,
    custom: true, nPlayer: true, minPlayers: 2, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/TriviaGame')),
    startRound: () => ({
      round: {
        phase: 'question',
        qNum: 0,
        deckSeed: Math.floor(Math.random() * 2147483647),
        // Question START, not deadline — the page computes the deadline as
        // qStartAt + QUESTION_MS. Stamping this in the future gave everyone
        // a 30s Q1 with free max-speed points.
        qStartAt: Date.now(),
        answers: null,
      },
    }),
  },
  {
    type: 'battleship', label: 'BATTLESHIP',
    desc: 'sink the hidden fleet', Icon: BattleshipIcon,
    badge: 'BS', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-08-21',
    durationMin: 8, tags: ['thinky'], solo: true,
    custom: true,
    Page: lazyWithRetry(() => import('../pages/BattleshipGame')),
  },
  {
    type: 'faceoff', label: 'FACE OFF',
    desc: 'ask, flip, name the hidden face', Icon: FaceOffIcon,
    badge: 'FO', maxWidth: 'max-w-sm',
    category: 'board',
    addedAt: '2026-10-10',
    durationMin: 4, tags: ['thinky', 'quick'], solo: true,
    // The page draws its own seats (secret face + faces left), so the shell's
    // player cards are hidden. Everything lives in `round` (faceoffLogic.js).
    custom: true, focusPage: true, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/FaceOffGame')),
  },
  {
    type: 'mancala', label: 'MANCALA',
    desc: 'sow & capture', Icon: MancalaIcon,
    badge: 'MC', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-08-22',
    durationMin: 8, tags: ['thinky'], solo: true,
    BoardComponent: MancalaBoard,
    focus: true,
    setup: () => import('./gameSetup/mancala'),
  },
  {
    type: 'checkers', label: 'CHECKERS',
    desc: 'jumps forced, kings crown', Icon: CheckersIcon,
    badge: 'CK', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-08-22',
    durationMin: 8, tags: ['thinky'], solo: true,
    custom: true,
    Page: lazyWithRetry(() => import('../pages/CheckersGame')),
    setup: () => import('./gameSetup/checkers'),
  },
  {
    type: 'airhockey', label: 'AIR HOCKEY',
    desc: 'flick the puck, score 7', Icon: AirHockeyIcon,
    badge: 'AH', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-08-22',
    durationMin: 5, tags: ['skill'], solo: true,
    custom: true, realtime: true, p2p: true,
    Page: lazyWithRetry(() => import('../pages/AirHockeyGame')),
  },
  {
    type: 'puckrush', label: 'PUCK RUSH',
    desc: 'sling every puck through the gap', Icon: PuckRushIcon,
    badge: 'PK', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-10-10',
    durationMin: 4, tags: ['skill', 'quick'], solo: true,
    custom: true, realtime: true, p2p: true,
    Page: lazyWithRetry(() => import('../pages/PuckRushGame')),
  },
  {
    type: 'stickyfingers', label: 'STICKY FINGERS',
    desc: 'grab the loot, outlast rival grips, stash it first', Icon: StickyFingersIcon,
    badge: 'ST', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-10-10',
    durationMin: 4, tags: ['skill', 'quick'], solo: true,
    // Online is a 2-player duel on the pong family's peer-to-peer transport
    // (X hosts the sim). Solo against 1–3 bots and 2–4 people on one phone run
    // the same sim offline: /solo/stickyfingers and /local/stickyfingers.
    custom: true, realtime: true, p2p: true, localMaxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/StickyFingersGame')),
    LocalPage: lazyWithRetry(() => import('../pages/StickyFingersDemo').then(m => ({ default: m.StickyFingersLocal }))),
  },
  {
    type: 'bonkbuggies', label: 'BONK BUGGIES',
    desc: 'bonk their helmet, save your own', Icon: BonkBuggiesIcon,
    badge: 'BG', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-10-10',
    durationMin: 3, tags: ['skill', 'quick', 'frantic'], solo: true,
    // Real-time physics duel (bonkLogic.js): X hosts the sim, first to 5 points.
    custom: true, realtime: true, p2p: true,
    Page: lazyWithRetry(() => import('../pages/BonkBuggiesGame')),
  },
  {
    type: 'quiver', label: 'QUIVER',
    desc: 'a limited quiver, one spinning wheel, everyone shoots at once', Icon: QuiverIcon,
    badge: 'QV', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-10-10',
    durationMin: 4, tags: ['skill', 'quick'], solo: true,
    // Online is a 2-player duel on the pong family's peer-to-peer transport
    // (X hosts the sim). Solo against 1–3 bots (or as a team against the
    // wheel) and 2–4 people on one phone run the same sim offline:
    // /solo/quiver and /local/quiver.
    custom: true, realtime: true, p2p: true, localMaxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/QuiverGame')),
    LocalPage: lazyWithRetry(() => import('../pages/QuiverDemo').then(m => ({ default: m.QuiverLocal }))),
  },
  {
    type: 'fenderbender', label: 'FENDER BENDER',
    desc: 'shove rivals off the road · up to 4 on one phone', Icon: FenderBenderIcon,
    badge: 'FD', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-10-10',
    durationMin: 5, tags: ['skill', 'party', 'quick'], solo: true,
    // Online it is a two-car duel on the pong stack (host sim, WebRTC
    // snapshots). The LocalPage seats 2-4 people on one phone, or one person
    // against bots, on the same sim with no network.
    custom: true, realtime: true, p2p: true, localMaxPlayers: 4,
    localBlurb: 'ONE PHONE · EVERYONE DRIVES AT ONCE',
    Page: lazyWithRetry(() => import('../pages/FenderBenderGame')),
    LocalPage: lazyWithRetry(() => import('../pages/FenderBenderDemo')),
  },
  {
    type: 'artillery', label: 'ARTILLERY',
    desc: 'angle, power, bracket', Icon: ArtilleryIcon,
    badge: 'AR', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-08-22',
    durationMin: 8, tags: ['skill', 'thinky'], solo: true,
    custom: true, focusPage: true,
    Page: lazyWithRetry(() => import('../pages/ArtilleryGame')),
    setup: () => import('./gameSetup/artillery'),
  },
  {
    type: 'archery', label: 'ARCHERY',
    holdsFolds: true,
    classicLabel: 'ARCHERY', classicBlurb: 'Draw, loose and score on the neon range.',
    desc: 'draw, loose, score the neon range', Icon: ArcheryIcon,
    badge: 'AR', maxWidth: 'max-w-md',
    category: 'reflex', addedAt: '2026-09-27',
    durationMin: 8, tags: ['skill', 'quick'], solo: true,
    custom: true, focusPage: true, waitForStart: true,
    localMaxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/ArcheryGame')),
    LocalPage: lazyWithRetry(() => import('../pages/ArcheryDemo').then(m => ({ default: m.ArcheryLocal }))),
    setup: () => import('./gameSetup/archery'),
  },
  {
    type: 'archery4', label: 'ARCHERY RANGE 4P',
    variantOf: 'archery', variantLabel: '4P RANGE',
    variantBlurb: 'Pass the range around. 2 to 4 archers.',
    desc: 'pass the range around · 2–4 archers', Icon: ArcheryIcon,
    badge: 'AR4', maxWidth: 'max-w-md',
    category: 'reflex', addedAt: '2026-09-27',
    durationMin: 10, tags: ['skill', 'party'],
    custom: true, focusPage: true, nPlayer: true, minPlayers: 2, maxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/ArcheryGame')),
    setup: () => import('./gameSetup/archery'),
  },
  {
    type: 'darts', label: 'STEADY HAND',
    desc: 'hold, aim, let go · race to zero or own the board', Icon: DartsIcon,
    badge: 'DT', maxWidth: 'max-w-md',
    category: 'reflex', addedAt: '2026-10-10',
    durationMin: 8, tags: ['skill', 'party'], solo: true,
    // Rides the uid-keyed room model (lobby → host START), like Yacht. The
    // lobby picks and the match are one object under `round` (dartsLogic.js):
    // an append-only list of landing points that every client replays.
    // Solo (vs a bot) and pass-and-play 2–4 run the same replay offline via
    // LocalPage — see supportsLocalPlay.
    custom: true, focusPage: true, nPlayer: true, minPlayers: 2, maxPlayers: 4, // dartsLogic MIN/MAX_PLAYERS (gameSetup.test.js checks)
    Page: lazyWithRetry(() => import('../pages/DartsGame')),
    LocalPage: lazyWithRetry(() => import('../pages/DartsDemo')),
    setup: () => import('./gameSetup/darts'),
  },
  {
    type: 'minigolf', label: 'MINIGOLF',
    desc: 'pull, putt, sink it', Icon: MinigolfIcon,
    badge: 'MG', maxWidth: 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-09-27',
    durationMin: 10, tags: ['skill', 'party'], solo: true,
    // Turn-based putting for 2–4 on the uid-keyed room model (lobby → host
    // START, like Chain Reaction 4P). The room stores only each stroke's
    // integer inputs; every client replays them through the deterministic sim
    // (minigolfLogic.replayCourse), so there is no turn pointer to keep in sync.
    // Solo (PAR RUN / VS BOT) and pass-and-play 2–4 run the same replay
    // offline via LocalPage — see supportsLocalPlay.
    custom: true, focusPage: true, nPlayer: true, minPlayers: 2, maxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/MinigolfGame')),
    LocalPage: lazyWithRetry(() => import('../pages/MinigolfLocal')),
    startRound: (players) => {
      const seats = Object.values(players || {})
        .filter(p => p && p.playerId && p.online !== false)
        .sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0) || String(a.playerId).localeCompare(String(b.playerId)))
        .slice(0, 4)
      if (seats.length < 2) return null
      return {
        golfOrder: seats.map(p => p.playerId),
        golfShots: null, golfSkip: null, golfAway: null,
      }
    },
  },
  {
    type: 'animalstack', label: 'ANIMAL STACK',
    desc: 'drop animals, don\'t topple the tower', Icon: AnimalStackIcon,
    badge: 'AS', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-09-27',
    durationMin: 6, tags: ['skill', 'party'], solo: true,
    // 2-4 seat uid-keyed room (lobby → START), turn-based physics replayed
    // deterministically on every client over RTDB — see animalStackRoom.js.
    // LocalPage: /local/animalstack is its own 2-4 player pass-and-play page.
    custom: true, focusPage: true, nPlayer: true, minPlayers: 2, maxPlayers: 4, localMaxPlayers: 4,
    Page: lazyWithRetry(() => import('../pages/AnimalStackGame')),
    LocalPage: lazyWithRetry(() => import('../pages/AnimalStackDemo').then(m => ({ default: m.AnimalStackLocal }))),
    setup: () => import('./gameSetup/animalStack'),
  },
  {
    type: 'birdseye', label: 'BIRDSEYE',
    desc: 'sling the flock, ride the shot', Icon: BirdseyeIcon,
    badge: 'BE', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-10-06',
    durationMin: 5, tags: ['skill', 'quick'], solo: true,
    // Solo is World 1's five forts (/solo/birdseye). Online is a 2P duel on
    // one fort, Artillery's model: the room stores bsFort + an append-only
    // bsShots list and every client replays it (birdseyeLogic.replayDuel).
    soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: '5 farm forts to topple. Ride the shot from the beak.', // birdseyeCore FORTS.length (gameSetup.test.js checks)
    custom: true, focusPage: true,
    Page: lazyWithRetry(() => import('../pages/BirdseyeGame')),
    setup: () => import('./gameSetup/birdseye'),
  },
  {
    type: 'wirecrossed', label: 'WIRE CROSSED',
    desc: 'one sees the bomb, one reads the manual', Icon: WireCrossedIcon,
    badge: 'WX', maxWidth: 'max-w-md',
    category: 'reflex',
    addedAt: '2026-09-26',
    // Co-op: Tech and Handbook defuse together (both scores +1 per bomb);
    // roles swap every bomb via the rotating starter (firstMoverUpdates).
    // solo: false — the manual and the device are useless alone.
    durationMin: 4, tags: ['frantic', 'thinky'], solo: false,
    custom: true, coop: true, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/WireCrossedGame')),
    setup: () => import('./gameSetup/wireCrossed'),
  },
  {
    type: 'twotruths', label: 'TWO TRUTHS',
    hidden: true,
    desc: 'spot the lie', Icon: TwoTruthsIcon,
    badge: 'TT', maxWidth: 'max-w-sm',
    category: 'word',
    durationMin: 3, tags: ['quick', 'thinky'],
    // simultaneous: both players write and guess every round, so there is no
    // first mover to pick; the page renders MatchScoreRail itself.
    custom: true, simultaneous: true, hidePlayerCards: true, matchTarget: 3,
    Page: lazyWithRetry(() => import('../pages/TwoTruthsGame')),
  },
  {
    type: 'yacht', label: 'YACHT',
    desc: 'five dice, three rolls, thirteen boxes', Icon: YachtIcon,
    badge: 'YT', maxWidth: 'max-w-sm',
    category: 'dicebluff',
    addedAt: '2026-10-10',
    durationMin: 8, tags: ['luck', 'thinky'], solo: true,
    // Rides the uid-keyed room model (lobby → host START), like Chain
    // Reaction 4P. The whole match is one object under `round` (yachtLogic.js).
    custom: true, focusPage: true, nPlayer: true, minPlayers: 2, maxPlayers: 4, // yachtLogic MIN/MAX_PLAYERS (gameSetup.test.js checks)
    Page: lazyWithRetry(() => import('../pages/YachtGame')),
    setup: () => import('./gameSetup/yacht'),
  },
  {
    type: 'lazysusan', label: 'LAZY SUSAN',
    desc: 'tap when the food reaches your gate', Icon: LazySusanIcon,
    badge: 'LS', maxWidth: 'max-w-sm',
    category: 'reflex',
    addedAt: '2026-10-10',
    durationMin: 2, tags: ['skill', 'quick', 'party'], solo: true,
    // One shared turning plate, 2-4 seats on the uid-keyed room model (lobby →
    // host START). The match is one object under `round` (lazySusanLogic.js);
    // a taken piece is a write-once claim, so the first writer owns it.
    // LocalPage: /local/lazysusan is 2-4 on one phone, /solo/lazysusan a bot.
    custom: true, focusPage: true, nPlayer: true, minPlayers: 2, maxPlayers: 4, localMaxPlayers: 4, // lazySusanRound MIN/MAX_PLAYERS (gameSetup.test.js checks)
    Page: lazyWithRetry(() => import('../pages/LazySusanGame')),
    LocalPage: lazyWithRetry(() => import('../pages/LazySusanDemo').then(m => ({ default: m.LazySusanLocal }))),
    setup: () => import('./gameSetup/lazySusan'),
  },
  {
    type: 'bluff', label: 'BLUFF BATTLE',
    hidden: true,
    desc: 'outroll the liar', Icon: BluffIcon,
    badge: 'BB', maxWidth: 'max-w-sm',
    category: 'dicebluff',
    durationMin: 5, tags: ['luck', 'thinky'],
    custom: true,
    Page: lazyWithRetry(() => import('../pages/BluffBattleGame')),
  },
  {
    type: 'lanterns', label: 'LANTERNS',
    hidden: true,
    desc: 'see their cards, never yours', Icon: LanternsIcon,
    badge: 'LN', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-09-26',
    // Co-op (matchRules COOP_GAMES): a 20+ evening adds a team star to both
    // seats. The page deals and scores itself; state lives under `round`.
    durationMin: 20, tags: ['thinky'], solo: false,
    custom: true, coop: true, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/LanternsGame')),
  },
  {
    type: 'docking', label: 'DOCKING',
    hidden: true,
    desc: 'roll secret dice, dock in silence', Icon: DockingIcon,
    badge: 'DK', maxWidth: 'max-w-md',
    category: 'dicebluff',
    addedAt: '2026-09-26',
    // Co-op like Lanterns: a docked capsule adds a team star to both seats.
    durationMin: 12, tags: ['thinky', 'luck'], solo: false,
    custom: true, coop: true, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/DockingGame')),
  },
  {
    type: 'wavelength', label: 'WAVELENGTH',
    desc: 'guess the hidden target', Icon: WavelengthIcon,
    badge: 'WL', maxWidth: 'max-w-sm',
    category: 'party',
    durationMin: 10, tags: ['thinky'], solo: true,
    custom: true, nPlayer: true, minPlayers: 3, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/WavelengthGame')),
    setup: () => import('./gameSetup/wavelength'),
  },
  {
    type: 'fibbage', label: 'FIBBAGE',
    desc: 'bluff a believable answer', Icon: FibbageIcon,
    badge: 'FB', maxWidth: 'max-w-sm',
    category: 'party',
    durationMin: 10, tags: ['thinky'], solo: true,
    custom: true, nPlayer: true, minPlayers: 3, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/FibbageGame')),
    // deckSeed fixes a per-match shuffled prompt order every client agrees on
    // (G-02: a fixed 0,1,2… order replayed the same facts every match).
    startRound: () => ({ round: { phase: 'lying', promptIndex: 0, deckSeed: Math.floor(Math.random() * 2147483647) } }),
  },
  {
    type: 'spyfair', label: 'SPYFAIR',
    desc: 'find the spy among you', Icon: SpyfairIcon,
    badge: 'SF', maxWidth: 'max-w-sm',
    category: 'party',
    durationMin: 10, tags: ['thinky'], solo: true,
    custom: true, nPlayer: true, minPlayers: 3, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/SpyfairGame')),
    // no startRound — SpyfairGame drives its own round start
  },
  {
    type: 'headsup', label: 'HEADS UP',
    desc: 'act it out on the call', Icon: HeadsUpIcon,
    badge: 'HU', maxWidth: 'max-w-sm',
    category: 'party',
    addedAt: '2026-09-26',
    durationMin: 10, tags: ['party'],
    custom: true, nPlayer: true, minPlayers: 3, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/HeadsUpGame')),
    // no startRound — HeadsUpGame deals its own sealed turns
  },
  {
    type: 'chameleon', label: 'CHAMELEON',
    desc: 'blend in, or spot who can’t', Icon: ChameleonIcon,
    badge: 'CM', maxWidth: 'max-w-sm',
    category: 'party',
    addedAt: '2026-09-26',
    durationMin: 12, tags: ['thinky', 'party'],
    custom: true, nPlayer: true, minPlayers: 3, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/ChameleonGame')),
    // /local/chameleon: 3-8 people pass one phone round for the secret reveal.
    localMaxPlayers: 8,
    localBlurb: 'ONE PHONE · PASS IT ROUND FOR THE SECRET',
    LocalPage: lazyWithRetry(() => import('../pages/ChameleonLocal')),
    // no startRound — ChameleonGame deals its own sealed rounds
  },
  {
    type: 'wordduel', label: 'WORD DUEL',
    holdsFolds: true,
    classicLabel: 'WORD DUEL', classicBlurb: 'Race each other to guess the word.',
    desc: 'race to guess the word', Icon: WordDuelIcon,
    badge: 'WD', maxWidth: 'max-w-sm',
    category: 'word',
    addedAt: '2026-07-04',
    durationMin: 3, tags: ['quick', 'thinky'], solo: true,
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Five words. Fewer guesses, more points.',
    custom: true, simultaneous: true, matchTarget: 3, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/WordDuelGame')),
  },
  {
    type: 'wordcoop', label: 'WORD CO-OP',
    variantOf: 'wordduel', variantLabel: 'WORD CO-OP',
    variantBlurb: 'Solve one word together.',
    desc: 'solve one word together', Icon: WordCoopIcon,
    badge: 'WC', maxWidth: 'max-w-md',
    category: 'word',
    addedAt: '2026-09-18',
    durationMin: 4, tags: ['quick', 'thinky'], solo: true,
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Solve word after word. One miss ends the streak.',
    // coop: partners never "claim a win" from each other (Game.jsx skips the
    // abandoned-opponent banner); the page lets the online partner play on.
    custom: true, hidePlayerCards: true, coop: true,
    Page: lazyWithRetry(() => import('../pages/WordCoopGame')),
  },
  {
    type: 'converge', label: 'CONVERGE',
    desc: 'type the same word together', Icon: ConvergeIcon,
    badge: 'CV', maxWidth: 'max-w-md',
    category: 'word',
    addedAt: '2026-09-26',
    // Co-op: both lock a word at once until the two words match. Stars and
    // the chain history live in `round` (ConvergeGame); scores count chains.
    // `quiet` while words are being written: agreeing a word in chat would
    // make every chain a free ★★★.
    durationMin: 6, tags: ['quick'], solo: false,
    custom: true, simultaneous: true, coop: true, hidePlayerCards: true,
    quiet: (game) => game?.status === 'playing' && game?.round?.phase === 'write',
    Page: lazyWithRetry(() => import('../pages/ConvergeGame')),
  },
  {
    type: 'wordrace', label: 'WORD RACE',
    variantOf: 'wordduel', variantLabel: 'WORD RACE',
    variantBlurb: 'Solve the same word first.',
    desc: 'solve the same word first', Icon: WordRaceIcon,
    badge: 'WR', maxWidth: 'max-w-4xl',
    category: 'word',
    addedAt: '2026-09-18',
    durationMin: 3, tags: ['quick', 'thinky'], solo: true,
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Three minutes. Solve as many words as you can.',
    custom: true, simultaneous: true, matchTarget: 3, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/WordRaceGame')),
  },
  {
    type: 'wordhunt', label: 'WORD HUNT',
    desc: 'race to find the most words', Icon: WordHuntIcon,
    // Desktop: grid beside the score and word list (WordHuntGame).
    badge: 'WH', maxWidth: 'max-w-md lg:max-w-3xl',
    category: 'word',
    addedAt: '2026-07-11',
    durationMin: 2, tags: ['quick', 'thinky'], solo: true,
    custom: true, simultaneous: true, matchTarget: 3, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/WordHuntGame')),
    setup: () => import('./gameSetup/wordHunt'),
  },
  {
    type: 'password', label: 'PASSWORD',
    desc: 'clue the word for your partner', Icon: PasswordIcon,
    badge: 'PW', maxWidth: 'max-w-sm',
    category: 'word',
    addedAt: '2026-09-18',
    // Co-op since the D1 decision: partners share one team score over 12
    // rounds, so there is no opponent to claim a win from. solo: false keeps VS AI
    // unoffered and the /solo/password demo off the solo shelf (OFF_SHELF,
    // pages/demos/partyBlurbs.js); the demo stays reachable at its URL.
    durationMin: 12, tags: ['thinky'], solo: false,
    custom: true, coop: true, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/PasswordGame')),
  },
  {
    type: 'anagrams', label: 'ANAGRAMS',
    desc: 'race to find words', Icon: AnagramsIcon,
    badge: 'AG', maxWidth: 'max-w-sm',
    category: 'word',
    addedAt: '2026-09-18',
    durationMin: 3, tags: ['quick', 'thinky'], solo: true,
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'One rack, 90 seconds. Find every word you can.',
    custom: true, simultaneous: true, hidePlayerCards: true, matchTarget: 2,
    Page: lazyWithRetry(() => import('../pages/AnagramsGame')),
  },
  {
    type: 'hunch', label: 'HUNCH',
    desc: 'play cards in order, no talking', Icon: HunchIcon,
    badge: 'HN', maxWidth: 'max-w-md',
    category: 'board',
    addedAt: '2026-09-26',
    // Co-op and silent: `quiet` hides typed chat (emotes stay). The run —
    // hands, pile, lives — lives in `round` (HunchGame); scores count levels.
    durationMin: 8, tags: ['thinky'], solo: false,
    custom: true, simultaneous: true, coop: true, quiet: true, hidePlayerCards: true,
    Page: lazyWithRetry(() => import('../pages/HunchGame')),
  },
  // ── Memory shelf additions (docs/design/MEMORY-GAMES-SHAPE.md) ──
  // Solo runs on /solo/:type (MemoryRunSolo) and online duels on one engine
  // (MemoryDuelGame, room node `mem`): same seeded deal for both, shared 3-2-1.
  {
    type: 'verbalmemory', label: 'VERBAL MEMORY',
    hidden: true,
    desc: 'seen it before, or new?', Icon: VerbalMemoryIcon,
    badge: 'VB', maxWidth: 'max-w-sm',
    category: 'memory', addedAt: '2026-10-02',
    durationMin: 3, tags: ['quick', 'thinky'], solo: true,
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Beat your best run. No waiting.',
    custom: true, simultaneous: true,
    Page: lazyWithRetry(() => import('../pages/MemoryDuelGame')),
    setup: () => import('./gameSetup/memoryRace'),
  },
  {
    type: 'nback', label: 'N-BACK',
    hidden: true,
    desc: 'match the cell n steps back', Icon: NBackIcon,
    badge: 'NB', maxWidth: 'max-w-xs',
    category: 'memory', addedAt: '2026-10-02',
    durationMin: 3, tags: ['thinky'], solo: true,
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Beat your best run. No waiting.',
    custom: true, simultaneous: true,
    Page: lazyWithRetry(() => import('../pages/MemoryDuelGame')),
    setup: () => import('./gameSetup/memoryRace'),
  },
  {
    type: 'cupshuffle', label: 'CUP SHUFFLE',
    variantOf: 'simon', variantLabel: 'CUP SHUFFLE',
    variantBlurb: 'Follow the ball under the cups.',
    desc: 'follow the ball under the cups', Icon: CupShuffleIcon,
    badge: 'CS', maxWidth: 'max-w-sm',
    category: 'memory', addedAt: '2026-10-02',
    durationMin: 2, tags: ['quick'], solo: true,
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Beat your best run. No waiting.',
    custom: true, simultaneous: true,
    Page: lazyWithRetry(() => import('../pages/MemoryDuelGame')),
    setup: () => import('./gameSetup/memoryRace'),
  },
  {
    type: 'whatchanged', label: 'WHAT CHANGED?',
    variantOf: 'simon', variantLabel: 'WHAT CHANGED?',
    variantBlurb: 'Spot the change from memory.',
    desc: 'spot the change from memory', Icon: WhatChangedIcon,
    badge: 'WC', maxWidth: 'max-w-sm',
    category: 'memory', addedAt: '2026-10-02',
    durationMin: 3, tags: ['quick', 'thinky'], solo: true,
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Beat your best run. No waiting.',
    custom: true, simultaneous: true,
    Page: lazyWithRetry(() => import('../pages/MemoryDuelGame')),
    setup: () => import('./gameSetup/memoryRace'),
  },
  {
    type: 'kimsgame', label: 'LOST & FOUND',
    variantOf: 'simon', variantLabel: 'LOST & FOUND',
    variantBlurb: "What's missing from the tray?",
    desc: "what's missing from the tray?", Icon: KimsGameIcon,
    badge: 'LF', maxWidth: 'max-w-sm',
    category: 'memory', addedAt: '2026-10-02',
    durationMin: 3, tags: ['quick', 'thinky'], solo: true,
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Beat your best run. No waiting.',
    custom: true, simultaneous: true,
    Page: lazyWithRetry(() => import('../pages/MemoryDuelGame')),
    setup: () => import('./gameSetup/memoryRace'),
  },
  {
    type: 'nametags', label: 'NAME TAGS',
    variantOf: 'simon', variantLabel: 'NAME TAGS',
    variantBlurb: 'Put the names back on the faces.',
    desc: 'put the names back on the faces', Icon: NameTagsIcon,
    badge: 'NT', maxWidth: 'max-w-sm',
    category: 'memory', addedAt: '2026-10-02',
    durationMin: 3, tags: ['thinky'], solo: true,
    soloRun: true, soloLabel: 'PLAY SOLO', soloBadge: '1P', soloBlurb: 'Beat your best run. No waiting.',
    custom: true, simultaneous: true,
    Page: lazyWithRetry(() => import('../pages/MemoryDuelGame')),
    setup: () => import('./gameSetup/memoryRace'),
  },
  {
    type: 'splitsignal', label: 'SPLIT SIGNAL',
    hidden: true,
    desc: 'two halves, one pattern — co-op', Icon: SplitSignalIcon,
    badge: 'SS', maxWidth: 'max-w-sm',
    category: 'memory', addedAt: '2026-10-02',
    // Co-op: the team's cleared levels are both players' score.
    durationMin: 4, tags: ['thinky'], solo: false,
    custom: true, simultaneous: true, coop: true,
    Page: lazyWithRetry(() => import('../pages/SplitSignalGame')),
    setup: () => import('./gameSetup/memoryRace'),
  },
  {
    type: 'pairs', label: 'PAIRS',
    desc: 'match the hidden pairs', Icon: PairsIcon,
    badge: 'PR', maxWidth: 'max-w-md',
    category: 'memory',
    addedAt: '2026-07-11',
    durationMin: 6, tags: ['thinky'], solo: true,
    classicLabel: '6×6',
    classicBlurb: '18 pairs. First to 10 clinches.',
    BoardComponent: PairsBoard,
    focus: true,
    setup: () => import('./gameSetup/pairs'),
  },
  {
    type: 'pairs4', label: 'PAIRS 4×4',
    desc: 'a quick 16-card memory duel', Icon: PairsIcon,
    badge: 'PR4', maxWidth: 'max-w-sm',
    category: 'memory',
    addedAt: '2026-10-02',
    durationMin: 2, tags: ['quick', 'thinky'], solo: true,
    variantOf: 'pairs', variantLabel: '4×4',
    variantBlurb: '8 pairs on big cards. First to 5 clinches.',
    BoardComponent: PairsBoard,
    focus: true,
    setup: () => import('./gameSetup/pairs'),
  },
  {
    type: 'sketch', label: 'SKETCH',
    desc: 'draw & guess the word', Icon: SketchIcon,
    badge: 'SK', maxWidth: 'max-w-sm',
    category: 'party',
    addedAt: '2026-07-11',
    durationMin: 10, tags: ['thinky'],
    custom: true, nPlayer: true, minPlayers: 2, maxPlayers: 8,
    // A visitor can JOIN a match in progress: they guess from the next round
    // and draw from the next cycle (sketchJoinLogic.js).
    midJoin: true,
    Page: lazyWithRetry(() => import('../pages/SketchGame')),
    setup: () => import('./gameSetup/sketch'),
  },
  {
    type: 'codewords', label: 'CODE WORDS',
    desc: 'team clues, hidden agents', Icon: CodeWordsIcon,
    badge: 'CW', maxWidth: 'max-w-lg',
    category: 'party',
    addedAt: '2026-09-26',
    durationMin: 15, tags: ['thinky', 'party'], solo: false,
    custom: true, nPlayer: true, minPlayers: 4, maxPlayers: 8,
    Page: lazyWithRetry(() => import('../pages/CodeWordsGame')),
    // no startRound — CodeWordsGame deals its own boards (teams + sealed key)
  },
  {
    type: 'justone', label: 'JUST ONE',
    desc: 'co-op clues, duplicates cancel', Icon: JustOneIcon,
    badge: 'J1', maxWidth: 'max-w-sm',
    category: 'party',
    addedAt: '2026-09-26',
    durationMin: 15, tags: ['thinky', 'party'], solo: false,
    custom: true, nPlayer: true, minPlayers: 3, maxPlayers: 8,
    // `quiet` from the clues to the guess: the clue-givers know the word, so
    // typed chat would let anyone hand it to the guesser.
    quiet: (game) => game?.status === 'playing' && JUST_ONE_QUIET_PHASES.has(game?.round?.phase),
    Page: lazyWithRetry(() => import('../pages/JustOneGame')),
    // no startRound — JustOneGame deals its own sealed cards
  },
]

const NEW_BADGE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000

export const isNewGame = (entry, now = new Date()) => {
  if (!entry?.addedAt) return false
  const addedAt = new Date(entry.addedAt)
  return now.getTime() - addedAt.getTime() <= NEW_BADGE_WINDOW_MS
}

// The catalog's NEW rail, and the set behind the cards' NEW mark
// (lib/catalogTags.js): base entries inside the window, newest first,
// registry order breaking ties.
export const getNewGames = (entries, now = new Date()) =>
  entries
    .map((entry, i) => ({ entry, i }))
    .filter(({ entry }) => !entry.variantOf && isNewGame(entry, now))
    .sort((a, b) => String(b.entry.addedAt).localeCompare(String(a.entry.addedAt)) || a.i - b.i)
    .map(({ entry }) => entry)

// The party lobby (party-first rooms, src/lib/partyLogic.js): a room starts
// here and comes back here between games. Not a catalogue game, so it lives
// outside GAME_TYPES (the picker, search, counts and HOW TO PLAY all walk the
// registry) but resolves through getGameConfig like any room type.
export const PARTY_LOBBY = {
  type: 'party', label: 'PARTY', desc: 'pick a game together', category: 'party',
  nPlayer: true, minPlayers: 1, maxPlayers: 4, custom: true, hidePlayerCards: true, Icon: PartyIcon,
  Page: lazyWithRetry(() => import('../pages/PartyLobby')),
}

/** The games a list may offer: every mode, without the hidden ones. */
export const LISTED_GAMES = GAME_TYPES.filter(t => !t.hidden)

/** The one game count the app quotes: a card per game, modes not counted. */
export const GAME_COUNT = LISTED_GAMES.filter(t => !t.variantOf).length

/** The name on a game's card, which can stand for more than the game itself. */
export const cardName = (cfg) => cfg.cardLabel || cfg.label


export const getGameConfig = (type) => (type === PARTY_LOBBY.type ? PARTY_LOBBY : GAME_TYPES.find(t => t.type === type) ?? GAME_TYPES[0])

// Whether this build knows `type`. getGameConfig falls back to the first entry
// (TIC TAC TOE) for an unknown type, so a room opened by an older build after a
// newer one switched it to a game this build doesn't have would render, and
// write, as tic-tac-toe. The room shell checks this first and asks for an
// update instead.
export const isKnownGameType = (type) => typeof type === 'string' && (type === PARTY_LOBBY.type || GAME_TYPES.some(t => t.type === type))

// 2P turn-based games: one seat must act first, so the waiting room (and
// rematch) asks who starts. Real-time, party, and simultaneous races skip
// this and still auto-start when the second player sits.
export function usesFirstMover(gameType) {
  const cfg = GAME_TYPES.find(t => t.type === gameType)
  if (!cfg) return false
  return !cfg.nPlayer && !cfg.realtime && !cfg.simultaneous
}

// Offline local pass-and-play (hot-seat, no Firebase): same eligibility as a
// standard registry-driven board game — a real board/win-checker, not custom
// (hidden-info or bespoke-state) logic, not nPlayer, simultaneous, or realtime.
export function supportsLocalPlay(gameType) {
  const cfg = GAME_TYPES.find(t => t.type === gameType)
  if (!cfg) return false
  // A custom game can opt in with its own pass-and-play page (`LocalPage`),
  // rendered by Demo.jsx's local route instead of the generic board engine.
  if (cfg.LocalPage) return true
  // A custom online page that keeps a turn-based board for pass-and-play.
  if (cfg.localBoard && cfg.BoardComponent) return true
  return !!cfg.BoardComponent && !cfg.custom && !cfg.nPlayer && !cfg.simultaneous && !cfg.realtime
}

export function resolveGoesFirst(goesFirst) {
  if (goesFirst === 'O') return 'O'
  if (goesFirst === 'random') return Math.random() < 0.5 ? 'X' : 'O'
  return 'X'
}

export function firstMoverUpdates(gameType, symbol) {
  if (!usesFirstMover(gameType)) return {}
  if (gameType === 'hangwoman') {
    return { 'round/setter': symbol }
  }
  if (gameType === 'bluff') {
    return { 'bluffRound/turn': symbol }
  }
  if (gameType === 'faceoff') {
    return { 'round/fTurn': symbol }
  }
  if (gameType === 'password') {
    // Password's first clue-giver is `starter` (PasswordGame reads it when it
    // deals the first round); writing currentTurn here was silently ignored.
    return { starter: symbol }
  }
  if (gameType === 'wirecrossed') {
    // The starter is this bomb's Tech; nextStarter alternates it every bomb.
    return { 'wire/tech': symbol }
  }
  return { currentTurn: symbol }
}

// Merges firstMoverUpdates into a freshGameState() patch. Firebase update()
// rejects a patch holding both `round` and `round/setter` ("ancestor of
// another path"), which made NEW MATCH / PLAY AGAIN fail outright for
// Hangwoman and Bluff; nested first-mover paths are folded into the parent
// object the fresh state already carries.
export function withFirstMover(fresh, gameType, symbol) {
  const out = { ...fresh }
  for (const [path, value] of Object.entries(firstMoverUpdates(gameType, symbol))) {
    const [head, ...rest] = path.split('/')
    if (!rest.length || !(head in out)) { out[path] = value; continue }
    const base = out[head] && typeof out[head] === 'object' ? { ...out[head] } : {}
    let node = base
    rest.slice(0, -1).forEach(key => {
      node[key] = node[key] && typeof node[key] === 'object' ? { ...node[key] } : {}
      node = node[key]
    })
    node[rest[rest.length - 1]] = value
    out[head] = base
  }
  return out
}

export const GAME_CATEGORIES = [
  { id: 'board',     label: 'BOARD',  full: 'BOARD GAMES' },
  { id: 'reflex',    label: 'REFLEX', full: 'REFLEX & SKILL' },
  { id: 'memory',    label: 'MEMORY', full: 'MEMORY' },
  { id: 'word',      label: 'WORD',   full: 'WORD GAMES' },
  { id: 'dicebluff', label: 'DICE',   full: 'DICE & BLUFF' },
  { id: 'party',     label: 'PARTY',  full: 'PARTY · 2–8 PLAYERS' },
]

export const getPlayerTag = (cfg) =>
  cfg?.nPlayer ? `${cfg.minPlayers}-${cfg.maxPlayers}P` : '2P'

// Nulls for every game-specific field — spread into freshGameState so switching
// games clears the previous game's keys from Firebase.
const FIELD_NULLS = {
  uWon: null, uActiveBoard: null,
  passNote: null, pieSwap: null,
  lastFrom: null, lastTo: null,
  sosLines: null,
  simonSequence: null, simonProgress: null, simonMiss: null, simonReplayUsed: null,
  simonDeadline: null, vmDeadline: null,
  chimpLevel: null, chimpLayout: null,
  chimpProgressX: null, chimpProgressO: null,
  chimpDoneX: null, chimpDoneO: null,
  chimpRoundStartedAt: null, chimpMiss: null,
  chimpFailX: null, chimpFailO: null, chimpTimeX: null, chimpTimeO: null,
  vmLevel: null, vmPattern: null, vmClicked: null, vmClears: null, vmMiss: null,
  vmClickedX: null, vmClickedO: null, vmDoneX: null, vmDoneO: null, vmFailX: null, vmFailO: null,
  vmTimeX: null, vmTimeO: null, vmRoundStartedAt: null,
  mem: null,
  numRound: null,
  reactionTimesX: null, reactionTimesO: null,
  aimTimesX: null, aimTimesO: null, aimMissesX: null, aimMissesO: null,
  aimEndTime: null, aimTargetX: null, aimTargetO: null,
  aimScoreX: null, aimScoreO: null,
  aimHitsX: null, aimHitsO: null,
  aimFriendlyX: null, aimFriendlyO: null,
  typingConfig: null, mathConfig: null, firstcutConfig: null,
  typingPassage: null, typingStartedAt: null,
  typingFinishedAtX: null, typingFinishedAtO: null,
  typingProgressX: null, typingProgressO: null,
  typingWpmX: null, typingWpmO: null,
  typingAccX: null, typingAccO: null,
  mathSeed: null, mathQIndex: null, mathQStartAt: null, // mathQIndex/mathQStartAt: legacy shared-index keys, kept so stale rooms still clear
  mathQIndexX: null, mathQIndexO: null,
  mathScoreX: null, mathScoreO: null,
  mathStreakX: null, mathStreakO: null,
  mathCorrectX: null, mathCorrectO: null,
  mathWrongX: null, mathWrongO: null,
  mathStartedAt: null, mathEndTime: null,
  wordhuntGrid: null, wordhuntStartedAt: null,
  wordhuntWordsX: null, wordhuntWordsO: null,
  wordhuntScoreX: null, wordhuntScoreO: null,
  wordhuntDoneX: null, wordhuntDoneO: null,
  wordhuntReadyX: null, wordhuntReadyO: null,
  diceScoreX: null, diceScoreO: null, diceTurnScore: null, diceLast: null,
  diceRolls: null, diceRollIndex: null, diceRoll: null,
  diceSeed: null, diceSeedCommitX: null, diceSeedRevealX: null, diceSeedB: null,
  diceSeedCommitter: null, diceSeedResets: null, // Pig seed-loss recovery (pigSeedProtocol.js)
  bluffRound: null,
  wire: null, // wirecrossed
  pongScoreX: null, pongScoreO: null, pongMode: null, signaling: null, matchLength: null,
  arrowsRound: null, arrowsSeed: null, arrowsStartedAt: null, arrowsDifficulty: null,
  arrowsGoneX: null, arrowsGoneO: null, arrowsLivesX: null, arrowsLivesO: null,
  // updraft / updraftduo: the whole round (seed, start, seats, hazards, keys).
  updraft: null,
  // Retired shared-board keys: still nulled so rooms from before the race
  // rework shed them on the next reset.
  arrowsLevel: null, arrowsCleared: null,
  arrowsTrapSeen: null, arrowsLastBlocked: null, arrowsSeen: null,
  snakeScoreX: null, snakeScoreO: null,
  tronScoreX: null, tronScoreO: null,
  sumoScoreX: null, sumoScoreO: null,
  spaceduelScoreX: null, spaceduelScoreO: null,
  spaceduelHitsX: null, spaceduelHitsO: null,
  paintScoreX: null, paintScoreO: null,
  pacmacScoreX: null, pacmacScoreO: null,
  crMoves: null,
  crLastMove: null,
  // chainreaction4 (nPlayer variant): per-game deal + elimination marks.
  crPlaced: null,
  crEliminated: null,
  crSeatSymbols: null,
  crCpus: null,
  // M-47: last cell/edge played, written by every board move so boards can
  // render a persistent marker after the placement animation ends.
  lastMove: null,
  // M-48: transient "extra turn" signal (D&B/SOS) — cleared on the next write.
  extraTurn: null,
  blockadePawnX: null, blockadePawnO: null,
  blockadeWallsX: null, blockadeWallsO: null,
  blockadeMoves: null,
  pairsDeck: null, pairsFlipped: null, pairsDeadline: null,
  mancalaPits: null, mancalaLast: null,
  airhockeyScoreX: null, airhockeyScoreO: null,
  bonkScoreX: null, bonkScoreO: null,
  artillerySeed: null, artilleryShots: null,
  // BIRDSEYE duel: the fort being played and the append-only shot list.
  bsFort: null, bsShots: null,
  archeryFormat: null, archerySeed: null, archeryShots: null,
  archeryPhase: null, archeryTied: null, archeryShootOffShots: null,
  archerySeatUids: null, archeryTurnStartedAt: null,
  // Animal Stack: the whole match (seats, hearts, drops, checkpoint) in one node.
  stack: null,
  // Minigolf per-match inputs (minigolfLogic.replayCourse). The lobby picks
  // golfCourse / golfClock are room-level house rules and stay out of here.
  golfOrder: null, golfShots: null, golfSkip: null, golfAway: null,
  minesSeed: null, minesStartedAt: null,
  minesRevealedX: null, minesRevealedO: null,
  minesDeadX: null, minesDeadO: null,
  minesDoneX: null, minesDoneO: null,
  // N-player races (raceLogic.js): the last round's ranking. The live round
  // itself sits in `round`.
  raceResult: null,
  // Cup races (raceLogic CUP_RACES_BY_GAME): how many races of the cup have been run.
  cupRaces: null,
  herdCow: null,
  chatLog: null,
  // emote currently leaks across game switches — clear it too. `emotes` is
  // the reaction list that replaced it (old clients still write `emote`).
  emote: null,
  emotes: null,
  // Ataxx ply counter for the anti-cycle move cap (getAtaxxWinner).
  ataxxMoves: null,
  // Kamisado forced-color chain: color index 0-7 the current mover must play
  // (null = any tower). Shared state, lives outside round. Tower identity is
  // explicit: kamisadoTowers[sym][k] = cell of sym's home-color-k tower —
  // towers keep their home color after cross-color marches.
  kamisadoColor: null,
  kamisadoTowers: null,
  // Onitama card pool: 2/2 hands + face-up spare. Numbers rotate every move;
  // they never leave play, so switching games must clear them.
  onitamaHandX: null, onitamaHandO: null, onitamaSpare: null,
  // Quarto shared shelf + the piece the current mover must place.
  quartoUnplaced: null, quartoPending: null,
  // Santorini worker positions (heights live in `board`).
  santoriniWorkers: null,
  // Game-night mode (src/lib/nightLogic.js): the finished match already
  // counted into `night`, and players the host removed for this match. Both
  // reset with every fresh round/match/switch. Room-level night keys —
  // `night`, `queue`, `partyRoom`, `hostUid`, `locked`, `timerScale` — are
  // deliberately NOT here: they survive switches and NEW MATCH.
  nightMark: null,
  kicked: null,
  // Arrival (arrivalLogic.js): the 3·2·1 stamp of this match's first move, and
  // the anonymous "someone opened your link" signals. Both belong to one
  // match's start, so a rematch or a switch drops them.
  startsAt: null,
  arriving: null,
}

const JUST_ONE_QUIET_PHASES = new Set(['clues', 'compare', 'guess', 'judging'])

/** Does the room hide typed chat right now? Registry `quiet` is either a
 * flag (HUNCH: always) or a function of the room (CONVERGE: while writing). */
export function isQuietRoom(cfg, game) {
  return typeof cfg?.quiet === 'function' ? !!cfg.quiet(game) : !!cfg?.quiet
}

export function freshGameState(gameType, previous = null) {
  const cfg = getGameConfig(gameType)
  if (!isGameSetupLoaded(gameType)) {
    throw new Error(`freshGameState(${gameType}): the game's setup is not loaded yet (await loadGameSetup first)`)
  }
  if (cfg.fresh) return { ...FIELD_NULLS, ...cfg.fresh(previous) }
  if (cfg.nPlayer) {
    // The lobby's CPU seats ride a rematch.
    const crCpus = gameType === 'chainreaction4' && previous?.gameType === gameType ? previous.crCpus ?? null : null
    return { ...FIELD_NULLS, board: null, boxes: null, currentTurn: null, round: null, crCpus }
  }
  if (gameType === 'hangwoman') {
    return { ...FIELD_NULLS, board: null, currentTurn: null, boxes: null,
      round: { setter: 'X', phase: 'setting', wrongCount: 0 } }
  }
  if (gameType === 'simon') {
    return { ...FIELD_NULLS, board: null, boxes: null, round: null,
      currentTurn: 'X', simonSequence: null, simonProgress: 0 }
  }
  if (gameType === 'pong') {
    // currentTurn omitted (null) — Pong has no turns, so Game.jsx's move-sound
    // detection stays silent and the page drives its own audio.
    // matchLength: rounds needed to win the match (default 3 = best-of-5).
    // pongMode: rule set from pongLogic's MODES. Both are the host's lobby
    // picks, so a rematch (previous = this room) keeps them.
    const keep = previous?.gameType === 'pong' ? previous : null
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null,
      pongScoreX: 0, pongScoreO: 0,
      matchLength: keep?.matchLength ?? 3,
      pongMode: keep?.pongMode ?? 'classic' }
  }
  if (gameType === 'snake') {
    // currentTurn omitted (null) — Snake is real-time with no turns.
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null,
      snakeScoreX: 0, snakeScoreO: 0 }
  }
  if (gameType === 'tron') {
    // Single-round: no currentTurn, no mid-round score counter. tronScore keys
    // are cosmetic (1 for the winner, 0 otherwise) for the finished card.
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null,
      tronScoreX: 0, tronScoreO: 0 }
  }
  if (gameType === 'sumo') {
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null,
      sumoScoreX: 0, sumoScoreO: 0 }
  }
  if (gameType === 'spaceduel') {
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null,
      spaceduelScoreX: 0, spaceduelScoreO: 0,
      spaceduelHitsX: 0, spaceduelHitsO: 0 }
  }
  if (gameType === 'paint') {
    // currentTurn omitted (null) — Paint is real-time with no turns.
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null,
      paintScoreX: 0, paintScoreO: 0 }
  }
  if (gameType === 'pacmac') {
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null,
      pacmacScoreX: 0, pacmacScoreO: 0 }
  }
  if (gameType === 'dice' || gameType === 'dice-big') {
    // Both Pig variants share the dice state shape and the commit-reveal
    // seed protocol; dice-big previously fell through to the generic board
    // branch and never got a seed, leaving every roll rejected.
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: 'X',
      diceScoreX: 0, diceScoreO: 0, diceTurnScore: 0, diceLast: null,
      diceRolls: [], diceRollIndex: 0, diceRoll: null,
      diceSeed: null, diceSeedCommitX: null, diceSeedRevealX: null, diceSeedB: null,
      diceSeedCommitter: null, diceSeedResets: null }
  }
  if (gameType === 'battleship') {
    // currentTurn null — the page drives its own shot sounds (hangwoman
    // precedent). Everything else lives in round; no new top-level keys.
    return { ...FIELD_NULLS, board: null, boxes: null, currentTurn: null,
      round: { phase: 'placing' } }
  }
  if (gameType === 'faceoff') {
    // currentTurn null: turns live in round.fTurn (Battleship precedent). The
    // first seated client deals the faces by writing round.fSeed.
    return { ...FIELD_NULLS, board: null, boxes: null, currentTurn: null,
      round: { fTurn: 'X' } }
  }
  if (gameType === 'stickyfingers' || gameType === 'fenderbender' || gameType === 'quiver') {
    // Realtime (pong family): the round lives in the host's sim, the room only
    // holds the standard winner/scores.
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null }
  }
  if (gameType === 'lazysusan') {
    // The match is one `round` object written at START; nothing else to reset.
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null }
  }
  if (gameType === 'puckrush') {
    // Realtime (pong family): the round lives in the host's sim, the room only
    // holds the standard winner/scores.
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null }
  }
  if (gameType === 'bonkbuggies') {
    // Realtime (pong family): the match lives in the host's sim; the room holds
    // the points for spectators and the finished screen.
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null,
      bonkScoreX: 0, bonkScoreO: 0 }
  }
  if (gameType === 'airhockey') {
    // Realtime (pong family): currentTurn null, page drives its own audio.
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null,
      airhockeyScoreX: 0, airhockeyScoreO: 0 }
  }
  if (gameType === 'twotruths') {
    return { ...FIELD_NULLS, board: null, currentTurn: null, boxes: null,
      round: { phase: 'writing', roundNum: 1 } }
  }
  if (gameType === 'bluff') {
    return { ...FIELD_NULLS, board: null, boxes: null, round: null, currentTurn: null,
      bluffRound: { phase: 'rolling', turn: 'X', diceCountX: 5, diceCountO: 5 } }
  }
  if (gameType === 'wordduel') {
    return { ...FIELD_NULLS, board: null, boxes: null, currentTurn: null,
      round: { phase: 'setting' } }
  }
  if (gameType === 'wordcoop') {
    return { ...FIELD_NULLS, board: null, boxes: null, currentTurn: null, round: null }
  }
  if (gameType === 'hunch' || gameType === 'converge') {
    // The page deals the run on first sight of a round without a phase.
    // PLAY AGAIN (which passes the room) keeps the best result so far; NEW
    // MATCH and a switch start from nothing.
    const best = previous?.gameType === gameType ? Number(previous.round?.best) || 0 : 0
    return { ...FIELD_NULLS, board: null, boxes: null, currentTurn: null,
      round: best ? { best } : null }
  }
  if (gameType === 'lanterns' || gameType === 'docking') {
    // Co-op pages deal on first view (the setup screen picks deck/approach),
    // so a fresh state is just an empty round.
    return { ...FIELD_NULLS, board: null, boxes: null, currentTurn: null, round: null }
  }
  if (gameType === 'wordrace') {
    return { ...FIELD_NULLS, board: null, boxes: null, currentTurn: null,
      round: null }
  }
  if (gameType === 'password') {
    return { ...FIELD_NULLS, board: null, boxes: null, currentTurn: null, round: null }
  }
  if (gameType === 'anagrams') {
    const previousRound = previous?.round
    return { ...FIELD_NULLS, board: null, boxes: null, currentTurn: null,
      round: previousRound
        ? {
          phase: 'ready',
          roundNum: (previousRound.roundNum || 1) + 1,
          usedRacks: previousRound.usedRacks || [],
        }
        : null }
  }
  return { ...FIELD_NULLS, board: Array(cfg.boardSize).fill(''), boxes: null, round: null, currentTurn: 'X' }
}

// Result-screen margin for a finished round (registry `resultMargin(game,
// viewerSymbol)`): `{ mine, theirs, total?, unit: [one, many] }`, or null when
// the game can't say — the result screen then keeps its plain copy
// (resultMoodLogic.js).
export function resultMarginFor(game, viewerSymbol) {
  return getGameConfig(game?.gameType)?.resultMargin?.(game, viewerSymbol) ?? null
}

// The reason room chat is locked for `uid` right now (registry `chatLocked`,
// e.g. the Sketch artist mid-round), or null when they may type.
export function chatLockFor(game, uid) {
  return getGameConfig(game?.gameType)?.chatLocked?.(game, uid) ?? null
}

// Lobby (challenge-created room) support ------------------------------------
//
// A challenge room is created with a concrete `gameType` (default tictactoe)
// plus `lobby: true`; status stays 'waiting' until either seated player taps
// START, which clears the flag. See CLAUDE.md's Data model delta.

// Forces a switch-updates patch back to 'waiting' (a lobby switch must never
// auto-start even once both seats are filled) and strips chatLog/emote from
// it so lobby chat/reactions survive a pre-game game-type switch — the
// freshGameState()-derived nulls in `updates` would otherwise wipe them via
// FIELD_NULLS. Does not mutate its input.
export function lobbySwitchOverrides(updates) {
  const out = { ...updates, status: 'waiting' }
  delete out.chatLog
  delete out.emote
  delete out.emotes
  return out
}

// Builds a party-first room (Home START A PARTY, Friends INVITE): the creator
// alone in the PARTY lobby, uid-keyed, hosting, capped at 4 (captain call D4).
// `partyRoom` marks it so switches reseat everyone (nightLogic) and `removed`
// / `partyCap` / `hostUid` last for the whole party.
export function buildPartyRoom({ name, avatar, playerId, now = Date.now(), cap = 4 }) {
  return {
    gameType: PARTY_LOBBY.type, status: 'waiting', lobby: true,
    partyRoom: true, partyCap: cap, hostUid: playerId,
    scores: {}, createdAt: now, lastActivityAt: now,
    players: { [playerId]: { name, joinedAt: now, playerId, online: true, avatar: avatar ?? null } },
    ...freshGameState(PARTY_LOBBY.type),
  }
}

// Builds the room doc for a friend challenge (Friends.jsx) — same X-seat/
// scores/createdAt shape Home.jsx uses for a link-created room, plus the
// `lobby: true` flag so both players land in a shared lobby instead of the
// challenger's game-type choice being forced up front.
export function buildChallengeRoom({ name, avatar, playerId, now = Date.now(), gameType = 'tictactoe' }) {
  return {
    gameType, status: 'waiting', lobby: true,
    scores: { X: 0, O: 0 }, createdAt: now, lastActivityAt: now,
    players: { X: { name, joinedAt: now, playerId, avatar } },
    ...freshGameState(gameType),
  }
}
