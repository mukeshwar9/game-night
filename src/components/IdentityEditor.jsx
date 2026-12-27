import { useState } from 'react'
import { toast } from 'sonner'
import Avatar from './Avatar'
import useBusy from '../hooks/useBusy'
import { canonicalAvatarId as canonicalAvatar, isKitAvatar } from '../lib/avatarKit'
import { NAME_MAX, validateName } from '../lib/onboardingLogic'
import { setProfile } from '../lib/social'
import { cn } from '@/lib/utils'
import Button from './ui/button'
import TextBox from './ui/text-box'

// Name editor for the Settings sheet (lazy-loaded from SettingsButton), with the
// way into the full-screen look editor and the pet sheet. Those are overlays of
// their own, so the sheet closes first (`onEditLook`, `onEditPet`). The name is
// a draft until SAVE; saving writes the profile and the localStorage mirror the
// synchronous Home/Game reads use.
export default function IdentityEditor({ name: savedName, avatar: savedAvatar, onDone, onEditLook, onEditPet }) {
  const [name, setName] = useState(savedName)
  const avatar = canonicalAvatar(savedAvatar)
  const [saving, runSave] = useBusy()
  const check = validateName(name)
  const dirty = check.ok && check.name !== savedName

  const save = () => runSave(async () => {
    if (!check.ok) return
    try {
      localStorage.setItem('playerName', check.name)
    } catch { /* quota */ }
    await setProfile({ displayName: check.name })
    toast.success('PROFILE SAVED!')
    onDone?.()
  }, () => toast.error("COULDN'T SAVE — TRY AGAIN."))

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="settings-name" className="font-pixel text-[9px] text-retro-dim tracking-widest">NAME</label>
        <TextBox
          id="settings-name"
          value={name}
          onChange={e => setName(e.target.value)}
          maxLength={NAME_MAX + 8}
          autoComplete="nickname"
          aria-invalid={!check.ok}
          aria-describedby="settings-name-note"
        />
        <p id="settings-name-note" role={check.ok ? undefined : 'alert'} className={cn('font-pixel text-[8px] leading-relaxed', check.ok ? 'text-retro-dim' : 'text-retro-p2')}>
          {check.ok ? 'CHANGES SHOW IN YOUR NEXT GAME' : check.error}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Avatar id={avatar} size={48} />
        <Button kind="second" onClick={onEditLook} aria-haspopup="dialog" className="flex-1 px-3">
          EDIT AVATAR
        </Button>
        {isKitAvatar(avatar) && (
          <Button kind="second" onClick={onEditPet} aria-haspopup="dialog" className="flex-1 px-3">
            PET
          </Button>
        )}
      </div>
      <div className="flex gap-2">
        <Button kind="second" onClick={onDone} disabled={saving}>
          CANCEL
        </Button>
        <Button onClick={save} disabled={!dirty} busy={saving} busyLabel="SAVING…" className="flex-1">
          SAVE
        </Button>
      </div>
    </div>
  )
}
