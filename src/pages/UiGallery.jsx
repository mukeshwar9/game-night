import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Button from '../components/ui/button'
import ChoiceRow from '../components/ui/choice-row'
import IconButton, { BackButton, CloseButton } from '../components/ui/icon-button'
import Panel from '../components/ui/panel'
import SwitchRow from '../components/ui/switch-row'
import TextBox from '../components/ui/text-box'
import { THEMES } from '../lib/theme'

// Development only (App.jsx): every shared part in every state, under any theme.
// `?theme=<id>` picks one; it is worn while the page is open and never saved.

// Pressed is the attribute the press rule in index.css reads; focus has no
// attribute, so its cell draws the ring of focusRing.css.
const STATES = [
  { name: 'rest' },
  { name: 'pressed', props: { 'data-pressed': true } },
  { name: 'focus', props: { className: 'outline outline-2 outline-offset-2 outline-retro-cta' } },
  { name: 'off', props: { disabled: true } },
]

function Row({ title, children }) {
  return (
    <Panel as="section" className="space-y-2">
      <h2 className="font-pixel text-xs text-retro-dim">{title}</h2>
      <div className="flex flex-wrap items-end gap-3">{children}</div>
    </Panel>
  )
}

function State({ name, children }) {
  return (
    <div className="space-y-1">
      {children}
      <p className="font-mono text-xs text-retro-dim">{name}</p>
    </div>
  )
}

export default function UiGallery() {
  const [params, setParams] = useSearchParams()
  const [own] = useState(() => document.documentElement.dataset.theme)
  const theme = params.get('theme') ?? own
  const [on, setOn] = useState(true)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    return () => { document.documentElement.dataset.theme = own }
  }, [theme, own])

  return (
    <main className="min-h-screen bg-retro-bg p-4">
      <div className="mx-auto w-full max-w-xl space-y-4">
        <header className="flex items-center gap-2">
          <BackButton as={Link} to="/" label="Back to home" />
          <h1 className="flex-1 font-pixel text-xs text-retro-text">SHARED PARTS</h1>
          <select
            aria-label="Theme"
            value={theme}
            onChange={e => setParams({ theme: e.target.value }, { replace: true })}
            className="min-h-11 rounded border border-retro-edge bg-retro-card px-2 font-mono text-sm text-retro-text"
          >
            {THEMES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </header>

        {['main', 'second', 'quiet', 'danger'].map(kind => (
          <Row key={kind} title={`BUTTON · ${kind.toUpperCase()}`}>
            {STATES.map(({ name, props }) => (
              <State key={name} name={name}><Button kind={kind} {...props}>PLAY</Button></State>
            ))}
            <State name="busy"><Button kind={kind} busy busyLabel="SAVING…">SAVE</Button></State>
          </Row>
        ))}

        <Row title="BUTTON · ONLY ACTION">
          <Button only>PLAY</Button>
        </Row>

        <Row title="ICON BUTTON">
          {STATES.map(({ name, props }) => (
            <State key={name} name={name}><IconButton kind="second" label={`Die, ${name}`} {...props}>⚄</IconButton></State>
          ))}
          <State name="close"><CloseButton className="m-0" /></State>
          <State name="back"><BackButton className="m-0" /></State>
        </Row>

        <Row title="CHOICE ROW">
          <State name="picked"><ChoiceRow selected>MATCHA</ChoiceRow></State>
          {STATES.map(({ name, props }) => (
            <State key={name} name={name}><ChoiceRow selected={false} {...props}>MATCHA</ChoiceRow></State>
          ))}
        </Row>

        <Row title="TEXT BOX">
          <State name="rest"><TextBox aria-label="Name" placeholder="your name" /></State>
          <State name="filled"><TextBox aria-label="Name, filled" defaultValue="Ivy" /></State>
          <State name="focus"><TextBox aria-label="Name, focused" defaultValue="Ivy" className="border-retro-p1" /></State>
          <State name="off"><TextBox aria-label="Name, off" defaultValue="Ivy" disabled /></State>
          <State name="wrong"><TextBox aria-label="Name, wrong" aria-invalid="true" defaultValue="!!" /></State>
        </Row>

        <Row title="SWITCH">
          <SwitchRow label="SOUND" checked={on} onChange={setOn} className="w-full" />
          <SwitchRow label="VIBRATION" checked={!on} onChange={v => setOn(!v)} className="w-full" />
        </Row>

        <Row title="PANEL">
          <Panel className="w-full">
            <p className="font-mono text-sm text-retro-text">Groups what belongs together. It is not a button.</p>
          </Panel>
        </Row>
      </div>
    </main>
  )
}
