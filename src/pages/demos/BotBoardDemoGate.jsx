import GameSetupGate from '../../components/GameSetupGate'
import { lazyWithRetry } from '../../lib/lazyWithRetry'

const BotBoardDemo = lazyWithRetry(() => import('./BotBoardDemo'))

// BotBoardDemo reads the registry's move hooks and starting state, which come
// with the game's setup chunk (games.js loadGameSetup). Both downloads share
// the caller's <Suspense> fallback, so the demo always mounts on a complete
// registry entry; a failed setup load reaches the error boundary.
export default function BotBoardDemoGate(props) {
  return (
    <GameSetupGate type={props.type}>
      <BotBoardDemo {...props} />
    </GameSetupGate>
  )
}
