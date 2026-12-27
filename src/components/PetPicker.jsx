import { useState } from 'react'
import { toast } from 'sonner'
import BottomSheet from './BottomSheet'
import Avatar from './Avatar'
import PetSprite from './PetSprite'
import { TierIcon } from './AvatarPicker'
import LockBadge from './premium/LockBadge'
import { useNavigate } from 'react-router-dom'
import useAccess from '../hooks/useAccess'
import useArrowsStars from '../hooks/useArrowsStars'
import useBusy from '../hooks/useBusy'
import { avatarItem, arrowsLock } from '../lib/avatarGate'
import { arrowsLockText, newUnearnedArrows } from '../lib/arrowsRewardsLogic'
import { isKitAvatar, decodeAvatar } from '../lib/avatarKit'
import { PET_FIELD, petOptions, petOf, withPet, petTierText, pickAction } from '../lib/avatarEditorLogic'
import { openPaywall } from '../lib/premiumUi'
import { setProfile } from '../lib/social'
import { sounds } from '../lib/sounds'
import { onRadioGroupKeyDown } from '../lib/radioGroupKeys'
import { tabStopIndex } from '../lib/rovingRadioLogic'
import { cn } from '@/lib/utils'
import Button from './ui/button'
import ChoiceRow from './ui/choice-row'
import { CloseButton } from './ui/icon-button'
import Panel from './ui/panel'

const PETS = petOptions()

// The pet picker: its own sheet and entry point, apart from the look editor. Pets
// are big cards drawn on their own (not a corner of a thumbnail), and the
// preview shows your full body with the pet beside you, the way rooms and the
// profile show it. A locked pet is tried on (the preview shows it, SAVE stays
// on your current pet) with UNLOCK one tap away. Classic critters have no pet
// slot, so they get a pointer to the look editor instead.
export default function PetPicker({ saved, onClose, onEditLook }) {
  const access = useAccess()
  const navigate = useNavigate()
  const arrowsStars = useArrowsStars()
  const selling = access.shop
  const [pet, setPet] = useState(petOf(saved))
  // A save from elsewhere while the sheet is open: an untouched choice follows
  // the new saved pet; a choice in progress stays. SAVE only writes the pet
  // field over the latest saved look, so a look change made elsewhere survives.
  const [basePet, setBasePet] = useState(petOf(saved))
  if (petOf(saved) !== basePet) {
    setBasePet(petOf(saved))
    if (pet === basePet) setPet(petOf(saved))
  }
  const [tryOn, setTryOn] = useState(null)
  const [saving, runSave] = useBusy()
  const kit = isKitAvatar(saved)
  const lockedItem = (id) => {
    const item = avatarItem(PET_FIELD, id)
    if (item) return access.isUnlocked(item) ? null : item
    return arrowsLock(PET_FIELD, id, arrowsStars)
  }
  const shownPet = tryOn ?? pet
  const dirty = pet !== petOf(saved)
  const shown = PETS.find(p => p.id === shownPet) || PETS[0]

  const pick = (id) => {
    const locked = lockedItem(id)
    const action = pickAction({ locked: Boolean(locked), tryOn: tryOn ? { field: PET_FIELD, id: tryOn } : null, field: PET_FIELD, id })
    sounds.move('X')
    if (action === 'commit') { setPet(id); setTryOn(null) }
    else if (action === 'clear') setTryOn(null)
    else setTryOn(id)
  }
  // Sheets never nest: close this one before the paywall opens.
  const unlock = () => {
    const item = lockedItem(tryOn)
    onClose()
    if (item) openPaywall(item)
  }
  // An Arrows pet is earned, not bought: close the sheet and go play.
  const playArrows = () => {
    onClose()
    navigate('/solo/arrows')
  }
  const tryOnLock = tryOn ? lockedItem(tryOn) : null

  const save = () => runSave(async () => {
    if (!dirty) { onClose(); return }
    // Never save a pet the campaign stars have not earned (a try-on never reaches `pet`, this is the backstop).
    if (isKitAvatar(saved) && newUnearnedArrows(decodeAvatar(saved), { ...decodeAvatar(saved), [PET_FIELD]: pet }, arrowsStars).length) {
      toast.error('THAT PET IS STILL LOCKED — EARN IT IN ARROWS.')
      return
    }
    await setProfile({ avatar: withPet(saved, pet) })
    toast.success(pet === 'none' ? 'PET PUT AWAY' : `${shown.label} IS WITH YOU!`)
    onClose()
  }, () => toast.error("COULDN'T SAVE YOUR PET — TRY AGAIN."))

  return (
    <BottomSheet onClose={onClose} ariaLabel="Pick a pet" className="bg-retro-card space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-pixel text-xs text-retro-cta text-glow-cta tracking-widest">YOUR PET</h2>
        <CloseButton onClick={onClose} />
      </div>

      {!kit ? (
        <div className="space-y-3 text-center">
          <p className="font-mono text-xs text-retro-dim leading-relaxed">Classic critters travel alone. Build a character in the look editor and a pet can come along.</p>
          <Button kind="second" onClick={onEditLook}>
            EDIT AVATAR
          </Button>
        </div>
      ) : (
        <>
          <Panel className="flex items-center gap-4 bg-retro-surface">
            <div key={`${shownPet}`} style={{ animation: 'place-pop 0.2s ease-out' }}>
              <Avatar animate id={withPet(saved, shownPet)} size={96} view="hero" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-pixel text-[10px] tracking-wider text-retro-text">{shownPet === 'none' ? 'NO PET' : shown.label}</p>
              <p className="font-mono text-[11px] leading-relaxed text-retro-dim">
                {tryOnLock?.kind === 'arrows' ? `${arrowsLockText(tryOnLock.stars, arrowsStars)} · Not saved.` : tryOn ? 'Trying on. Not saved.' : 'Walks beside you on your profile and full-body views.'}
              </p>
              {tryOn && (
                <div className="flex gap-2 pt-1">
                  {tryOnLock?.kind === 'arrows'
                    ? <Button onClick={playArrows} className="px-3">PLAY ARROWS</Button>
                    : <Button onClick={unlock} className="px-3">UNLOCK</Button>}
                  <Button kind="second" onClick={() => setTryOn(null)} className="px-3">TAKE OFF</Button>
                </div>
              )}
            </div>
          </Panel>

          <div role="radiogroup" aria-label="Pets" onKeyDown={onRadioGroupKeyDown} className="grid grid-cols-3 gap-2">
            {PETS.map((p, i) => {
              const selected = p.id === pet
              const trying = p.id === tryOn
              const locked = Boolean(lockedItem(p.id))
              const tierText = petTierText(p)
              const showTier = tierText && (selling || p.tier === 'earn')
              return (
                <ChoiceRow
                  key={p.id}
                  role="radio"
                  selected={selected}
                  tabIndex={i === tabStopIndex(PETS.map(o => o.id === pet)) ? 0 : -1}
                  aria-label={showTier ? `${p.label} (${tierText}${locked ? ', locked' : ''})` : p.label}
                  onClick={() => pick(p.id)}
                  className={cn('relative flex flex-col items-center gap-1.5 px-1 pt-3 pb-2', trying && 'border-dashed border-retro-cta')}
                >
                  <PetSprite id={p.id} scale={6} label={p.id === 'none' ? 'no pet' : `${p.label.toLowerCase()} pet`} />
                  <span className={cn('w-full text-center font-pixel text-[8px] leading-snug [overflow-wrap:anywhere]', selected ? 'text-retro-cta' : 'text-retro-text')}>{p.id === 'none' ? 'NO PET' : p.label}</span>
                  {showTier && <span className="w-full text-center font-pixel text-[7px] leading-tight text-retro-dim" aria-hidden="true">{p.tier === 'earn' ? p.note?.toUpperCase() : tierText}</span>}
                  {selected && (
                    <span aria-hidden="true" className="absolute top-1 left-1 w-4 h-4 rounded-sm bg-retro-cta text-retro-bg flex items-center justify-center"><TierIcon tier="earn" /></span>
                  )}
                  {showTier && (
                    <span aria-hidden="true" className="absolute top-1 right-1 min-w-4 h-4 px-0.5 rounded-sm bg-retro-bg/90 border border-retro-border flex items-center justify-center text-retro-cta">
                      {locked ? <LockBadge size={10} /> : <TierIcon tier={p.tier} />}
                    </span>
                  )}
                </ChoiceRow>
              )
            })}
          </div>

          <div className="flex gap-2">
            <Button kind="second" onClick={onClose} disabled={saving}>
              CANCEL
            </Button>
            <Button onClick={save} disabled={!dirty} busy={saving} busyLabel="SAVING…" className="flex-1">
              SAVE
            </Button>
          </div>
        </>
      )}
    </BottomSheet>
  )
}
