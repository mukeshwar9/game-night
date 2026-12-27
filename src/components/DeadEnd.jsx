import { Link } from 'react-router-dom'
import Button from './ui/button'
import Panel from './ui/panel'

// Shared dead-end screen (404, room not found, broken room): a clear title,
// one plain-language line, and always a way forward — never bare text.
export default function DeadEnd({ title, message, primary, secondary }) {
  return (
    <div className="min-h-[70vh] bg-retro-bg flex flex-col items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <Panel className="w-full max-w-sm p-6 text-center space-y-4">
        <p className="font-pixel text-sm text-retro-text tracking-wider">{title}</p>
        {message && <p className="font-mono text-sm text-retro-dim leading-relaxed">{message}</p>}
        <div className="flex flex-col gap-2 pt-1">
          {primary}
          {secondary ?? (
            <Button as={Link} kind="second" to="/">
              BACK TO HOME
            </Button>
          )}
        </div>
      </Panel>
    </div>
  )
}
