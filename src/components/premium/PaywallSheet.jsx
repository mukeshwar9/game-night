import BottomSheet from '../BottomSheet'
import LockBadge from './LockBadge'
import usePayCurrency from '../../hooks/usePayCurrency'
import { PRODUCTS, formatPrice, getPack } from '../../lib/premiumCatalog'
import { beginPurchase, closePaywall } from '../../lib/premiumUi'
import { Link } from 'react-router-dom'
import Button from '../ui/button'

// "This one is locked": opens when a locked theme, avatar item or emote is
// tapped. Two ways in — the whole Pass, or just the item's pack.
export default function PaywallSheet({ item }) {
  const pack = getPack(item.pack ?? '')
  const currency = usePayCurrency()
  return (
    <BottomSheet onClose={closePaywall} ariaLabel={`${item.label} is a premium item`} className="bg-retro-card space-y-4">
      <div className="text-center space-y-1">
        <div className="flex items-center justify-center gap-2">
          <LockBadge size={14} />
          <p className="font-pixel text-[10px] tracking-widest text-retro-cta">{item.label}</p>
        </div>
        <p className="font-mono text-[11px] text-retro-dim leading-relaxed">
          A look-only item. It never changes who wins, and every game stays free.
        </p>
      </div>

      <div className="space-y-2">
        <Button
          onClick={() => beginPurchase('pass-monthly')}
          className="w-full justify-between px-3"
        >
          <span>GET THE PASS</span>
          <span>{formatPrice(PRODUCTS['pass-monthly'], currency)}{currency === 'INR' ? '' : '/MO'}</span>
        </Button>
        <p className="font-mono text-[10px] text-retro-dim text-center">
          Unlocks every premium item, plus host perks your guests enjoy. {currency === 'INR' ? '30 days, no auto-renewal.' : 'First week free.'}
        </p>
        {pack && (
          <Button
            kind="second"
            onClick={() => beginPurchase(`pack-${pack.id}`)}
            className="w-full justify-between bg-retro-surface px-3"
          >
            <span>BUY {pack.label}</span>
            <span>{formatPrice(pack, currency)}</span>
          </Button>
        )}
      </div>

      <div className="flex items-center justify-between">
        <Link to="/pass" onClick={closePaywall} className="font-pixel text-[9px] tracking-wider text-retro-dim underline decoration-dotted underline-offset-2">SEE THE PASS</Link>
        <Button kind="quiet" onClick={closePaywall} className="px-3">NOT NOW</Button>
      </div>
    </BottomSheet>
  )
}
