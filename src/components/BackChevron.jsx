/** The drawn back arrow every header uses (the "←" character is a hairline in the pixel faces). */
export default function BackChevron({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square" aria-hidden="true">
      <path d="M15 4 L7 12 L15 20" />
    </svg>
  )
}
