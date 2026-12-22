import { useEffect } from 'react'

// A page-coloured strip the height of the top safe area, so a scrolled page
// never prints under the iPhone clock and battery (NavBar holds the only other
// top padding, and it scrolls or slides away). Shown only once the page has
// scrolled: at rest the themes' backdrop art reaches the top edge untouched.
export default function SafeTopStrip() {
  useEffect(() => {
    const root = document.documentElement
    const sync = () => root.classList.toggle('page-scrolled', window.scrollY > 0)
    sync()
    window.addEventListener('scroll', sync, { passive: true })
    return () => {
      window.removeEventListener('scroll', sync)
      root.classList.remove('page-scrolled')
    }
  }, [])
  return <div className="safe-top-strip" aria-hidden="true" data-testid="safe-top-strip" />
}
