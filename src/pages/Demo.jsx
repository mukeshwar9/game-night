import { Suspense, useState, useRef, useEffect } from 'react';
import LoadingLine from '../components/loading/LoadingLine';
import {
  TicTacToeIcon, HangwomanIcon, DotsAndBoxesIcon, SosIcon,
  SimonIcon, ChimpIcon, NumberMemoryIcon, VisualMemoryIcon, VerbalMemoryIcon, NBackIcon, CupShuffleIcon, WhatChangedIcon, KimsGameIcon, NameTagsIcon, ReactionIcon, AimIcon, PulpIcon, TypingIcon, MathIcon,
  ConnectFourIcon, GomokuIcon, ReversiIcon, OrderChaosIcon, DiceIcon,
  TwoTruthsIcon, BluffIcon, WavelengthIcon, FibbageIcon, SpyfairIcon, PongIcon, SnakeIcon,
  TronIcon, SumoIcon, SpaceDuelIcon, ChainReactionIcon, WordDuelIcon, WordCoopIcon, PasswordIcon, WordRaceIcon, AnagramsIcon, BlockadeIcon, PairsIcon,
  WordHuntIcon, PaintIcon, SketchIcon, PacmacIcon,
  HexIcon, MinesIcon, HerdIcon, TriviaIcon, BattleshipIcon,
  SimIcon, ChompIcon, BreakthroughIcon, AtaxxIcon, KamisadoIcon,
  OnitamaIcon, QuartoIcon, SantoriniIcon, LoaIcon, YavalathIcon,
  MancalaIcon, CheckersIcon, AirHockeyIcon, PuckRushIcon, FenderBenderIcon, BonkBuggiesIcon, SideKickIcon, DustKickIcon, YachtIcon, FaceOffIcon, ChopChopIcon, DartsIcon, StickyFingersIcon, QuiverIcon, LazySusanIcon, BamboozleIcon, FirstCutIcon, ArtilleryIcon, ArcheryIcon, ArrowsIcon, AnimalStackIcon, MinigolfIcon, BirdseyeIcon, UpdraftIcon,
} from '../components/GameIcons';
import { getGameConfig, supportsLocalPlay } from '../lib/games'
import { canFocusPage } from '../lib/focusLogic'
import { localPlayerRange } from '../lib/onePhoneLogic'
import { FocusPlay } from '../components/FocusStage'
import { useMusicScene } from '../lib/music'
import { ROW_ROW } from '../lib/features'
import { recordPlay } from '../lib/analytics'
import { recordRecentPlay } from '../lib/recentPlays'
import GamePickerSheet from '../components/GamePickerSheet';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import IntroCard from '../components/IntroCard';
import useOwnSeat from '../hooks/useOwnSeat';
import { introSeats } from '../lib/introCardLogic';
import HeadlineGames from '../components/HeadlineGames';
import { isAdVisit, isHeadlineGame } from '../lib/adLanding';
import { parseBeat } from '../lib/soloChallengeLogic'
import { VideoCallShell } from '../components/VideoCallLayout';
import { OFF_SHELF, PARTY_BLURB } from './demos/partyBlurbs';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import { scrollBehavior } from '../hooks/useMotionPref';

// Demos outside this file load on demand: the hub only needs the picker,
// and a /solo/:type deep link downloads just the one game it opens.
const BotBoardDemo = lazyWithRetry(() => import('./demos/BotBoardDemo'))
const PartyGameCard = lazyWithRetry(() => import('./demos/PartyGameCard'))
const ReactionDemo = lazyWithRetry(() => import('./demos/ReactionDemo'))
const TypingDemo = lazyWithRetry(() => import('./demos/TypingDemo'))
const AimTrainerDemo = lazyWithRetry(() => import('./demos/AimTrainerDemo'))
const PulpRushDemo = lazyWithRetry(() => import('./demos/PulpRushDemo'))
const MathDemo = lazyWithRetry(() => import('./demos/MathDemo'))
const SnakeDemo = lazyWithRetry(() => import('./demos/SnakeDemo'))
const PongDemo = lazyWithRetry(() => import('./PongDemo'))
const TronDemo = lazyWithRetry(() => import('./TronDemo'))
const SumoDemo = lazyWithRetry(() => import('./SumoDemo'))
const WavelengthDemo = lazyWithRetry(() => import('./WavelengthDemo'))
const FibbageDemo = lazyWithRetry(() => import('./FibbageDemo'))
const SpyfairDemo = lazyWithRetry(() => import('./SpyfairDemo'))
const SpaceduelDemo = lazyWithRetry(() => import('./SpaceduelDemo'))
const UpdraftDemo = lazyWithRetry(() => import('./UpdraftDemo'))
const PaintDemo = lazyWithRetry(() => import('./PaintDemo'))
const PacmacDemo = lazyWithRetry(() => import('./PacmacDemo'))
const MineRaceDemo = lazyWithRetry(() => import('./MineRaceDemo'))
const BattleshipDemo = lazyWithRetry(() => import('./BattleshipDemo'))
const MancalaDemo = lazyWithRetry(() => import('./MancalaDemo'))
const CheckersDemo = lazyWithRetry(() => import('./CheckersDemo'))
const AirHockeyDemo = lazyWithRetry(() => import('./AirHockeyDemo'))
const PuckRushDemo = lazyWithRetry(() => import('./PuckRushDemo'))
const StickyFingersDemo = lazyWithRetry(() => import('./StickyFingersDemo'))
const BonkBuggiesDemo = lazyWithRetry(() => import('./BonkBuggiesDemo'))
const QuiverDemo = lazyWithRetry(() => import('./QuiverDemo'))
const FenderBenderDemo = lazyWithRetry(() => import('./FenderBenderDemo'))
const SideKickDemo = lazyWithRetry(() => import('./SideKickDemo'))
const DustKickDemo = lazyWithRetry(() => import('./SideKickDemo').then((m) => ({ default: m.DustKickDemo })))
const YachtDemo = lazyWithRetry(() => import('./YachtDemo'))
const DartsLocal = lazyWithRetry(() => import('./DartsDemo'))
const FaceOffDemo = lazyWithRetry(() => import('./FaceOffDemo'))
const ChopChopDemo = lazyWithRetry(() => import('./ChopChopDemo'))
const LazySusanDemo = lazyWithRetry(() => import('./LazySusanDemo'))
const FirstCutDemo = lazyWithRetry(() => import('./FirstCutDemo'))
const BamboozleDemo = lazyWithRetry(() => import('./BamboozleDemo'))
const ArtilleryDemo = lazyWithRetry(() => import('./ArtilleryDemo'))
const ArcheryDemo = lazyWithRetry(() => import('./ArcheryDemo'))
const AnimalStackDemo = lazyWithRetry(() => import('./AnimalStackDemo'))
const MinigolfLocal = lazyWithRetry(() => import('./MinigolfLocal'))
const BirdseyeSolo = lazyWithRetry(() => import('./BirdseyeSolo'))
const TriviaDemo = lazyWithRetry(() => import('./TriviaDemo'))
const HerdDemo = lazyWithRetry(() => import('./HerdDemo'))
const ArrowsSolo = lazyWithRetry(() => import('./ArrowsSolo'))
const HangmanDemo = lazyWithRetry(() => import('./HangmanDemo'))
const WordSoloRun = lazyWithRetry(() => import('./WordSoloRun'))
const PasswordDemo = lazyWithRetry(() => import('./PasswordDemo'))
const WordHuntDemo = lazyWithRetry(() => import('./WordHuntDemo'))
const AnagramsSolo = lazyWithRetry(() => import('./AnagramsSolo'))
// Memory solo runs share one chunk.
const MemoryRunSolo = lazyWithRetry(() => import('./MemoryRunSolo'))
const SimonSolo = lazyWithRetry(() => import('./MemorySoloDemos').then(m => ({ default: m.SimonSolo })))
const VisualMemorySolo = lazyWithRetry(() => import('./MemorySoloDemos').then(m => ({ default: m.VisualMemorySolo })))
const ChimpSolo = lazyWithRetry(() => import('./MemorySoloDemos').then(m => ({ default: m.ChimpSolo })))
const NumberMemorySolo = lazyWithRetry(() => import('./MemorySoloDemos').then(m => ({ default: m.NumberMemorySolo })))

function DemoFallback() {
  return <LoadingLine className="py-12" />
}

// ─── Demo registry ────────────────────────────────────────────────────────────

const DEMOS = [
  // vs-AI board games
  { type: 'tictactoe',    short: 'TTT',           Icon: TicTacToeIcon,    Component: () => <BotBoardDemo type="tictactoe" />    },
  { type: 'tictactoe4',   short: 'TTT\n4×4',      Icon: TicTacToeIcon,    Component: () => <BotBoardDemo type="tictactoe4" />   },
  { type: 'ultimatettt',  short: 'ULTIMATE\nTTT', Icon: TicTacToeIcon,    Component: () => <BotBoardDemo type="ultimatettt" />  },
  { type: 'connectfour',  short: 'CONNECT\nFOUR', Icon: ConnectFourIcon,  Component: () => <BotBoardDemo type="connectfour" />  },
  { type: 'connectfour5', short: 'C4\nFIVE',      Icon: ConnectFourIcon,  Component: () => <BotBoardDemo type="connectfour5" /> },
  { type: 'connectfourpop', short: 'C4 POP\nOUT', Icon: ConnectFourIcon,  Component: () => <BotBoardDemo type="connectfourpop" /> },
  { type: 'dice-big',     short: 'PIG\nBIG',      Icon: DiceIcon,         Component: () => <BotBoardDemo type="dice-big" />     },
  { type: 'gomoku',       short: 'GOMOKU',        Icon: GomokuIcon,       Component: () => <BotBoardDemo type="gomoku" />       },
  { type: 'gomokuswap',   short: 'GOMOKU\nSWAP',  Icon: GomokuIcon,       Component: () => <BotBoardDemo type="gomokuswap" />   },
  { type: 'reversi',      short: 'REVERSI',       Icon: ReversiIcon,      Component: () => <BotBoardDemo type="reversi" />      },
  { type: 'orderchaos',   short: 'ORDER &\nCHAOS',Icon: OrderChaosIcon,   Component: () => <BotBoardDemo type="orderchaos" />   },
  { type: 'sos',          short: 'SOS',           Icon: SosIcon,          Component: () => <BotBoardDemo type="sos" />          },
  { type: 'dotsandboxes',  short: 'DOTS &\nBOXES',  Icon: DotsAndBoxesIcon,   Component: () => <BotBoardDemo type="dotsandboxes" />  },
  { type: 'dotsandboxes4', short: 'DOTS\n4×4',      Icon: DotsAndBoxesIcon,   Component: () => <BotBoardDemo type="dotsandboxes4" /> },
  { type: 'yacht',         short: 'YACHT',          Icon: YachtIcon,          Component: YachtDemo },
  { type: 'darts',         short: 'STEADY\nHAND',   Icon: DartsIcon,          Component: () => <DartsLocal mode="solo" /> },
  { type: 'dice',          short: 'PIG',            Icon: DiceIcon,           Component: () => <BotBoardDemo type="dice" />          },
  { type: 'chainreaction', short: 'CHAIN\nREACTION',Icon: ChainReactionIcon,  Component: () => <BotBoardDemo type="chainreaction" /> },
  { type: 'chainreaction6',short: 'CHAIN\n6×8',     Icon: ChainReactionIcon,  Component: () => <BotBoardDemo type="chainreaction6" /> },
  { type: 'blockade',      short: 'BLOCKADE',       Icon: BlockadeIcon,       Component: () => <BotBoardDemo type="blockade" /> },
  { type: 'pairs',         short: 'PAIRS',          Icon: PairsIcon,          Component: () => <BotBoardDemo type="pairs" /> },
  { type: 'pairs4',        short: 'PAIRS\n4×4',     Icon: PairsIcon,          Component: () => <BotBoardDemo type="pairs4" /> },
  { type: 'hex',           short: 'HEX',            Icon: HexIcon,            Component: () => <BotBoardDemo type="hex" /> },
  { type: 'sim',           short: 'SIM',            Icon: SimIcon,            Component: () => <BotBoardDemo type="sim" /> },
  { type: 'chomp',         short: 'CHOMP',          Icon: ChompIcon,          Component: () => <BotBoardDemo type="chomp" /> },
  { type: 'breakthrough',  short: 'BREAK\nTHROUGH', Icon: BreakthroughIcon,   Component: () => <BotBoardDemo type="breakthrough" /> },
  { type: 'ataxx',         short: 'ATAXX',          Icon: AtaxxIcon,          Component: () => <BotBoardDemo type="ataxx" /> },
  { type: 'kamisado',      short: 'KAMISADO',       Icon: KamisadoIcon,       Component: () => <BotBoardDemo type="kamisado" /> },
  { type: 'onitama',       short: 'ONITAMA',        Icon: OnitamaIcon,        Component: () => <BotBoardDemo type="onitama" /> },
  { type: 'quarto',        short: 'QUARTO',         Icon: QuartoIcon,         Component: () => <BotBoardDemo type="quarto" /> },
  { type: 'santorini',     short: 'SANTORINI',      Icon: SantoriniIcon,      Component: () => <BotBoardDemo type="santorini" /> },
  { type: 'loa',           short: 'LINES OF\nACTION', Icon: LoaIcon,          Component: () => <BotBoardDemo type="loa" /> },
  { type: 'yavalath',      short: 'YAVALATH',       Icon: YavalathIcon,       Component: () => <BotBoardDemo type="yavalath" /> },
  { type: 'battleship',    short: 'BATTLE\nSHIP',   Icon: BattleshipIcon,     Component: BattleshipDemo },
  { type: 'mancala',       short: 'MANCALA',        Icon: MancalaIcon,        Component: MancalaDemo },
  { type: 'checkers',      short: 'CHECKERS',       Icon: CheckersIcon,       Component: CheckersDemo },
  { type: 'airhockey',     short: 'AIR\nHOCKEY',    Icon: AirHockeyIcon,      Component: AirHockeyDemo },
  { type: 'faceoff',       short: 'FACE\nOFF',      Icon: FaceOffIcon,        Component: FaceOffDemo },
  { type: 'puckrush',      short: 'PUCK\nRUSH',     Icon: PuckRushIcon,       Component: PuckRushDemo },
  { type: 'stickyfingers', short: 'STICKY\nFINGERS', Icon: StickyFingersIcon,  Component: StickyFingersDemo },
  { type: 'bonkbuggies',   short: 'BONK\nBUGGIES',  Icon: BonkBuggiesIcon,    Component: BonkBuggiesDemo },
  { type: 'quiver',        short: 'QUIVER',          Icon: QuiverIcon,         Component: QuiverDemo },
  { type: 'fenderbender',  short: 'FENDER\nBENDER',  Icon: FenderBenderIcon,   Component: FenderBenderDemo },
  { type: 'sidekick',      short: 'SIDE\nKICK',      Icon: SideKickIcon,       Component: SideKickDemo },
  { type: 'dustkick',      short: 'DUST\nKICK',      Icon: DustKickIcon,       Component: DustKickDemo },
  { type: 'artillery',     short: 'ARTIL-\nLERY',   Icon: ArtilleryIcon,      Component: ArtilleryDemo },
  { type: 'archery',       short: 'ARCHERY',         Icon: ArcheryIcon,        Component: ArcheryDemo },
  { type: 'animalstack',   short: 'ANIMAL\nSTACK',  Icon: AnimalStackIcon,    Component: AnimalStackDemo },
  { type: 'minigolf',      short: 'MINI-\nGOLF',    Icon: MinigolfIcon,       Component: () => <MinigolfLocal mode="solo" /> },
  { type: 'birdseye',      short: 'BIRDS-\nEYE',    Icon: BirdseyeIcon,       Component: BirdseyeSolo, subheading: 'FIVE FARM FORTS' },
  // Skill bots
  { type: 'reaction',     short: 'REACTION\nTIME',Icon: ReactionIcon,     Component: ReactionDemo     },
  { type: 'aim',          short: 'AIM\nTRAINER',  Icon: AimIcon,          Component: AimTrainerDemo   },
  { type: 'chopchop',     short: ROW_ROW ? 'ROW\nROW' : 'CHOP\nCHOP',    Icon: ChopChopIcon,     Component: ChopChopDemo     },
  { type: 'lazysusan',    short: 'LAZY\nSUSAN',    Icon: LazySusanIcon,    Component: LazySusanDemo },
  { type: 'firstcut',     short: 'FIRST\nCUT',    Icon: FirstCutIcon,     Component: FirstCutDemo     },
  { type: 'bamboozle',    short: 'BAMBOO-\nZLE',  Icon: BamboozleIcon,    Component: BamboozleDemo    },
  { type: 'pulprush',     short: 'PULP\nRUSH',    Icon: PulpIcon,         Component: PulpRushDemo     },
  { type: 'typing',       short: 'TYPING\nRACE',  Icon: TypingIcon,       Component: TypingDemo       },
  { type: 'math',         short: 'MENTAL\nMATH',  Icon: MathIcon,         Component: MathDemo         },
  { type: 'pong',         short: 'PONG',          Icon: PongIcon,         Component: PongDemo         },
  { type: 'snake',        short: 'SNAKE\nBATTLE', Icon: SnakeIcon,        Component: SnakeDemo        },
  { type: 'tron',         short: 'TRON',          Icon: TronIcon,         Component: TronDemo         },
  { type: 'sumo',         short: 'SUMO\nARENA',   Icon: SumoIcon,         Component: SumoDemo         },
  { type: 'spaceduel',    short: 'SPACE\nDUEL',   Icon: SpaceDuelIcon,    Component: SpaceduelDemo    },
  { type: 'paint',        short: 'PAINT\nTURF',   Icon: PaintIcon,        Component: PaintDemo        },
  { type: 'pacmac',       short: 'PAC\nMAC',      Icon: PacmacIcon,       Component: PacmacDemo       },
  { type: 'minesweeper',  short: 'MINE\nRACE',    Icon: MinesIcon,        Component: MineRaceDemo     },
  { type: 'arrows',       short: 'ARROWS',        Icon: ArrowsIcon,       Component: ArrowsSolo, heading: 'ARROWS', subheading: 'PUZZLE · SOLO OR 2 PLAYERS' },
  { type: 'updraft',      short: 'UPDRAFT',       Icon: UpdraftIcon,      Component: UpdraftDemo       },
  // Memory — single-player runs (grow until you slip, beat your best)
  { type: 'simon',        short: 'SIMON',         Icon: SimonIcon,        Component: SimonSolo,        solo: true },
  { type: 'numbermemory', short: 'NUM\nMEMORY',   Icon: NumberMemoryIcon, Component: NumberMemorySolo, solo: true },
  { type: 'visualmemory', short: 'VIS\nMEMORY',   Icon: VisualMemoryIcon, Component: VisualMemorySolo, solo: true },
  { type: 'chimp',        short: 'CHIMP\nTEST',   Icon: ChimpIcon,        Component: ChimpSolo,        solo: true },
  { type: 'verbalmemory', short: 'VERBAL\nMEMORY', Icon: VerbalMemoryIcon, Component: () => <MemoryRunSolo type="verbalmemory" />, solo: true },
  { type: 'nback',        short: 'N-BACK',        Icon: NBackIcon,        Component: () => <MemoryRunSolo type="nback" />,        solo: true },
  { type: 'cupshuffle',   short: 'CUP\nSHUFFLE',  Icon: CupShuffleIcon,   Component: () => <MemoryRunSolo type="cupshuffle" />,   solo: true },
  { type: 'whatchanged',  short: 'WHAT\nCHANGED', Icon: WhatChangedIcon,  Component: () => <MemoryRunSolo type="whatchanged" />,  solo: true },
  { type: 'kimsgame',     short: 'LOST &\nFOUND', Icon: KimsGameIcon,     Component: () => <MemoryRunSolo type="kimsgame" />,     solo: true },
  { type: 'nametags',     short: 'NAME\nTAGS',    Icon: NameTagsIcon,     Component: () => <MemoryRunSolo type="nametags" />,     solo: true },
  // Solo / hangwoman
  { type: 'hangwoman',    short: 'HANGWOMAN',     Icon: HangwomanIcon,    Component: HangmanDemo      },
  { type: 'wordduel',     short: 'WORD\nDUEL',    Icon: WordDuelIcon,     Component: () => <WordSoloRun mode="wordduel" />, solo: true },
  { type: 'wordrace',     short: 'WORD\nRACE',    Icon: WordRaceIcon,     Component: () => <WordSoloRun mode="wordrace" />, solo: true },
  { type: 'wordcoop',     short: 'WORD\nCO-OP',   Icon: WordCoopIcon,     Component: () => <WordSoloRun mode="wordcoop" />, solo: true },
  { type: 'password',     short: 'PASS\nWORD',    Icon: PasswordIcon,     Component: PasswordDemo     },
  { type: 'wordhunt',     short: 'WORD\nHUNT',    Icon: WordHuntIcon,     Component: WordHuntDemo     },
  { type: 'anagrams',     short: 'ANA-\nGRAMS',   Icon: AnagramsIcon,     Component: AnagramsSolo, solo: true },
  // Party cards (2+ players only)
  { type: 'twotruths',    short: 'TWO\nTRUTHS',   Icon: TwoTruthsIcon,    Component: () => <PartyGameCard type="twotruths" />   },
  { type: 'bluff',        short: 'BLUFF',         Icon: BluffIcon,        Component: () => <PartyGameCard type="bluff" />       },
  { type: 'wavelength',   short: 'WAVE\nLENGTH',  Icon: WavelengthIcon,   Component: WavelengthDemo   },
  { type: 'fibbage',      short: 'FIBBAGE',       Icon: FibbageIcon,      Component: FibbageDemo      },
  { type: 'spyfair',      short: 'SPYFAIR',       Icon: SpyfairIcon,      Component: SpyfairDemo      },
  { type: 'herd',         short: 'HERD\nMIND',    Icon: HerdIcon,         Component: HerdDemo         },
  { type: 'trivia',       short: 'TRIVIA\nBLITZ', Icon: TriviaIcon,       Component: TriviaDemo       },
  { type: 'sketch',       short: 'SKETCH',        Icon: SketchIcon,       Component: () => <PartyGameCard type="sketch" />      },
]

// What the SWITCH GAME popup offers: the solo shelf, every demo you can
// actually play alone. OFF_SHELF demos stay reachable by deep link only.
const SOLO_PICKER_TYPES = DEMOS.map(d => d.type).filter(type => !OFF_SHELF.has(type))

// ─── Page ─────────────────────────────────────────────────────────────────────

// Pass-and-play pages that open on the shared intro card. A local constant,
// not a registry flag: src/lib/games.js is hashed into every game's HOW TO PLAY
// capture (ruleMedia.json), so touching it would need a full recapture.
const INTRO_CARD_LOCAL = new Set(['connectfour'])

// Local pass-and-play: two people share one screen/keyboard, alternating
// moves on the real BoardComponent with no bot and no Firebase. Reuses the
// generic BotBoardDemo engine (mode="local") — no per-game code needed.
function LocalPlayPage({ routeType }) {
  const cfg = getGameConfig(routeType)
  const navigate = useNavigate()
  const me = useOwnSeat()
  // INTRO_CARD_LOCAL games open on the shared intro card; PLAY starts the
  // board. Everything else goes straight to the board as before.
  const [started, setStarted] = useState(!INTRO_CARD_LOCAL.has(routeType))
  const playRecorded = useRef(false)
  useMusicScene('game', routeType)
  useEffect(() => {
    if (!started || playRecorded.current) return
    playRecorded.current = true
    recordPlay(routeType, 'local')
    recordRecentPlay(routeType, 'local')
  }, [routeType, started])

  if (!started) {
    return (
      <VideoCallShell><main className="min-h-screen bg-retro-bg flex flex-col items-center">
        <div className="w-full max-w-md p-4 pt-5 flex-1 flex flex-col">
          <IntroCard
            gameType={routeType}
            seats={introSeats(me, [{ id: 'friend', name: 'Friend' }])}
            modes={cfg.solo ? [{ id: 'solo', label: 'VS AI' }, { id: 'local', label: 'SAME PHONE' }] : undefined}
            mode="local"
            onMode={(id) => { if (id === 'solo') navigate(`/solo/${routeType}`) }}
            onPlay={() => setStarted(true)}
          />
        </div>
      </main></VideoCallShell>
    )
  }

  return (
    <VideoCallShell><main className="min-h-screen bg-retro-bg flex flex-col items-center">
      <div className="w-full max-w-md space-y-5 p-4 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="-mx-2 sm:mx-0 border border-retro-border rounded p-2 sm:p-4 bg-retro-card space-y-1">
          <h1 className="font-pixel text-xs text-retro-text text-center tracking-wider">
            {cfg.label}
          </h1>
          <p className="font-pixel text-[9px] text-retro-dim text-center">
            {cfg.localBlurb || 'PASS & PLAY · ONE SCREEN, TAKE TURNS'}{cfg.localMaxPlayers ? ` · ${localPlayerRange(cfg).min}-${cfg.localMaxPlayers} PLAYERS` : ''}
          </p>
          <div className="pt-3">
            <Suspense fallback={<DemoFallback />}>
              {cfg.LocalPage ? (
                canFocusPage(cfg)
                  ? <FocusPlay label={cfg.label}><cfg.LocalPage mode="local" /></FocusPlay>
                  : <cfg.LocalPage mode="local" />
              ) : <BotBoardDemo type={routeType} mode="local" />}
            </Suspense>
          </div>
        </div>
      </div>
    </main></VideoCallShell>
  )
}

// Explicit dead end for a deep-linked /solo/:type with no demo entry — an
// unknown type, or a registry type that advertises solo before its demo ships.
// It must never silently play a different game (GAMEPLAY-01: tictactoe4 /
// connectfour5 / dice-big used to fall back to their base game's demo). Kept in
// the hook-free dispatcher: DemoHub holds state and does not remount on param
// change, so a conditional return inside it would break rules-of-hooks.
function SoloNotAvailable({ routeType }) {
  // getGameConfig falls back to GAME_TYPES[0] for unknown types, so compare
  // back to distinguish "registry type, no demo" from a garbage deep link.
  const cfg = getGameConfig(routeType)
  const known = cfg?.type === routeType
  return (
    <VideoCallShell><main className="min-h-screen bg-retro-bg flex flex-col items-center">
      <div className="w-full max-w-md space-y-5 p-4 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="border border-retro-border rounded p-6 bg-retro-card text-center space-y-3">
          <p className="font-pixel text-[10px] text-retro-p2 text-glow-p2 tracking-wider">NO SOLO DEMO</p>
          <p className="font-mono text-xs text-retro-dim leading-relaxed">
            {known
              ? <>{cfg.label} DOESN&apos;T HAVE SOLO PLAY YET.</>
              : <>UNKNOWN GAME &quot;{String(routeType).toUpperCase()}&quot;.</>}
          </p>
          <div className="flex flex-col gap-2 pt-1">
            <Link
              to="/"
              className="min-h-11 flex items-center justify-center px-5 py-2.5 bg-retro-cta text-retro-bg font-pixel text-xs rounded hover:shadow-neon-cta transition press"
            >
              CREATE A ROOM →
            </Link>
            <Link
              to="/demo"
              className="min-h-11 flex items-center justify-center px-5 py-2.5 border border-retro-border text-retro-dim font-pixel text-xs rounded hover:border-retro-p1/50 hover:text-retro-text transition press"
            >
              ALL DEMOS
            </Link>
          </div>
        </div>
      </div>
    </main></VideoCallShell>
  )
}

// Dispatcher — no hooks of its own, so branching to a different child
// component ahead of any hook call stays rules-of-hooks safe.
export default function Demo({ mode }) {
  const { type: routeType } = useParams()

  if (mode === 'local' && routeType && supportsLocalPlay(routeType)) {
    return <LocalPlayPage key={routeType} routeType={routeType} />
  }
  // /solo/:type with no demo entry gets the explicit not-available card; only
  // a bare /demo (no type) or a valid /solo/:type reaches the hub.
  if (mode !== 'local' && routeType && !DEMOS.some(d => d.type === routeType)) {
    return <SoloNotAvailable routeType={routeType} />
  }
  // /local/:type with an invalid/ineligible type falls back to the hub below.
  return <DemoHub />
}

function DemoHub() {
  const { type: routeType } = useParams()
  const { search, state } = useLocation()
  const hasRouteType = !!routeType && DEMOS.some(d => d.type === routeType)
  const initialType = hasRouteType ? routeType : 'tictactoe'
  const [selected, setSelected] = useState(initialType)
  const [pickerOpen, setPickerOpen] = useState(false)
  const active = DEMOS.find(d => d.type === selected)
  useMusicScene('game', selected)

  // Party cards don't start an actual solo game (2+ players only) — every
  // other selection mounts a fresh bot/skill demo, so that's the play. Landing
  // on the bare /demo hub defaults to tictactoe with no explicit intent, so
  // that first mount is skipped — but arriving via a /solo/:type deep link
  // (e.g. from the catalog's VS AI option) IS an intentional play and should
  // be recorded immediately.
  const playRecorded = useRef(hasRouteType)
  useEffect(() => {
    if (!playRecorded.current) { playRecorded.current = true; return }
    if (!(selected in PARTY_BLURB)) { recordPlay(selected, 'solo'); recordRecentPlay(selected, 'solo') }
  }, [selected])

  // Campaign traffic on a headline game (/solo/:type from an ad) sees the
  // curated strip below the board; everyone else switches through the popup.
  const beat = hasRouteType ? parseBeat(search) : null
  const adLanding = hasRouteType && isHeadlineGame(routeType) && isAdVisit(search, state)
  const boardRef = useRef(null)
  const pick = (type) => {
    setSelected(type)
    requestAnimationFrame(() => boardRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }))
  }

  // Board-first: the game is the page. Switching lives in the shared
  // "play another game" popup (search + categories), not an inline grid.
  const switchButton = (
    <button
      type="button"
      onClick={() => setPickerOpen(true)}
      aria-haspopup="dialog"
      className="shrink-0 min-h-11 px-3 inline-flex items-center gap-2 rounded border border-retro-p1 text-retro-p1 font-pixel text-[9px] tracking-wider hover:shadow-neon-p1 transition press"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </svg>
      SWITCH GAME
    </button>
  )

  // Active demo — key forces fresh mount on game switch
  const board = (
    <div key={selected} ref={boardRef} data-demo-board className="scroll-mt-3 -mx-2 sm:mx-0 border border-retro-border rounded p-2 sm:p-4 bg-retro-card">
      <p className="font-pixel text-xs text-retro-text text-center tracking-wider mb-4">
        {getGameConfig(active.type)?.label || active.short.replace('\n', ' ')}{active.solo ? ' · SOLO RUN' : ''}
      </p>
      <Suspense fallback={<DemoFallback />}>
        {canFocusPage(getGameConfig(active.type))
          ? <FocusPlay label={getGameConfig(active.type).label}><active.Component /></FocusPlay>
          : <active.Component />}
      </Suspense>
    </div>
  )

  return (
    <VideoCallShell><main className="min-h-screen bg-retro-bg flex flex-col items-center">
      <div className="w-full max-w-md space-y-5 p-4 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <h1 className="font-pixel text-sm text-retro-cta tracking-wider whitespace-nowrap">{active?.heading ?? 'PLAY SOLO'}</h1>
            <p className="font-pixel text-[9px] text-retro-dim tracking-wider">{active?.subheading ?? (active?.solo ? 'BEAT YOUR BEST' : 'VS CPU')}<span className="max-sm:hidden"> · NO WAITING</span></p>
          </div>
          {switchButton}
        </div>
        {beat && (
          <p className="rounded border border-retro-win/60 bg-retro-tint-p1/20 px-3 py-2 text-center font-pixel text-[9px] tracking-wider text-retro-win" role="status">
            A FRIEND SET {beat} — CAN YOU BEAT IT?
          </p>
        )}
        {adLanding
          ? (
            <>
              {board}
              <Link
                to="/games?intent=friend"
                className="min-h-12 w-full flex items-center justify-center bg-retro-cta text-retro-bg font-pixel text-[10px] tracking-widest rounded hover:shadow-neon-cta transition press-card"
              >
                PLAY WITH A FRIEND
              </Link>
              <HeadlineGames heading="MORE QUICK GAMES" current={routeType} />
              <Link to="/demo" className="block min-h-11 py-3 text-center font-pixel text-[9px] text-retro-dim tracking-widest hover:text-retro-text">
                SEE ALL SOLO GAMES →
              </Link>
            </>
          )
          : board}
      </div>
      {pickerOpen && (
        <GamePickerSheet
          title="SWITCH SOLO GAME"
          onSwitch={pick}
          onClose={() => setPickerOpen(false)}
          allowTypes={SOLO_PICKER_TYPES}
          currentType={selected}
        />
      )}
    </main></VideoCallShell>
  )
}
