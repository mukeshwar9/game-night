import { cn } from '@/lib/utils'
import ChoiceRow from './ui/choice-row'

// EASY / NORMAL / HARD chips. Solo CPU levels use DifficultySlider; this row is
// left for pickers that are not a CPU level (Mine Race's mine count, via its own
// `label` / `ariaLabel`). `note` says when a change takes effect.
export default function CpuDifficultyChips({ levels, value, onChange, note, className, label = 'CPU', ariaLabel = 'CPU difficulty' }) {
  return (
    <div className={cn('space-y-1', className)}>
      <div role="group" aria-label={ariaLabel} className="flex items-center justify-center gap-1.5">
        <span className="font-pixel text-[8px] text-retro-dim tracking-widest mr-1">{label}</span>
        {levels.map(level => (
          <ChoiceRow key={level} selected={value === level} onClick={() => onChange(level)} className="border-2 px-4 uppercase">
            {level}
          </ChoiceRow>
        ))}
      </div>
      {note && <p className="text-center font-mono text-[9px] text-retro-dim">{note}</p>}
    </div>
  )
}
