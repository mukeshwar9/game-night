// Sits low on a waiting arena without dimming it, so the still first frame
// (where everyone starts) stays readable.
export default function StartPrompt({ waitingFor }) {
  return (
    <div className="absolute inset-x-0 bottom-[6%] z-20 flex justify-center pointer-events-none">
      <p role="status" data-testid="start-prompt" className="rounded border-2 border-retro-cta bg-retro-card px-3 py-2 text-center font-pixel text-[10px] leading-relaxed text-retro-cta">
        {waitingFor
          ? `WAITING FOR ${waitingFor.toUpperCase()}…`
          : <><span className="touch-hint">TOUCH TO START</span><span className="kbd-hint">CLICK OR PRESS A KEY TO START</span></>}
      </p>
    </div>
  )
}
