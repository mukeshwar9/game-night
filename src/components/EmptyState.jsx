// Shared "nothing here yet" treatment (M-85): a panel + brief pixel-caps
// copy, used anywhere a list/stat block has no content yet (GamePicker filters,
// Home/Profile stats, Friends list).
import Panel from './ui/panel'

export default function EmptyState({ children }) {
  return (
    <Panel className="p-4 text-center">
      <p className="font-pixel text-[9px] text-retro-dim tracking-wider">{children}</p>
    </Panel>
  )
}
