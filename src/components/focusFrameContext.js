import { createContext } from 'react'

// Set by FocusFrame (FocusStage.jsx) around a custom page. A page that draws its
// own full-viewport stage (ROW ROW's river) reads it to know focus mode is on
// and to offer its own way out: { on, exit }, or null outside focus mode.
export const FocusFrameContext = createContext(null)
