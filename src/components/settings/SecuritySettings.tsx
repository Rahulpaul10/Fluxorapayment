import { useState } from 'react'
import { useDisconnect } from 'wagmi'
import { ShieldCheck, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { appUrl } from '@/config/wallet'
import { clearSavedData } from '@/lib/preferences'
import { Card, Notice, Row } from '@/components/ui'

/** What stays private, what is stored in this browser, and the way to wipe it. */
export function SecuritySettings() {
  const { disconnect } = useDisconnect()
  const [confirming, setConfirming] = useState(false)

  const wipe = () => {
    disconnect()
    const n = clearSavedData()
    toast.success(n > 0 ? 'Saved data cleared. Reloading…' : 'Nothing was saved. Reloading…')
    window.setTimeout(() => window.location.reload(), 600)
  }

  return (
    <Card className="space-y-4">
      <div>
        <p className="label">Security</p>
        <h2 className="mt-1 flex items-center gap-2 font-display text-xl font-semibold text-white">
          <ShieldCheck size={20} className="text-flux-green" aria-hidden="true" /> Your keys, your funds
        </h2>
        <p className="mt-1 text-pretty text-sm text-slate-400">
          FLUXORA never asks for a private key or seed phrase. Every transaction is shown in your wallet and signed there. Arc mainnet moves real funds, and transactions cannot be reversed.
        </p>
      </div>
      <div className="divide-y divide-white/5">
        <Row label="Site your wallet sees" value={appUrl()} mono />
        <Row label="Saved in this browser" value="Address book, activity, payment records, preferences" />
      </div>
      <p className="text-xs text-slate-500">Check that the address bar shows the site you expect before you connect, and read every wallet prompt before you approve it.</p>

      <div className="space-y-3 border-t border-white/5 pt-4">
        <h3 className="font-display text-base font-semibold text-white">Clear saved data</h3>
        <p className="text-sm text-slate-400">Disconnects your wallet and removes the address book, activity, payment records and cached feeds from this browser. Your theme and reconnect choice stay. Nothing onchain is affected.</p>
        {confirming ? (
          <div className="space-y-3">
            <Notice tone="warn">This cannot be undone.</Notice>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary !min-h-[44px]" onClick={wipe} data-testid="clear-confirm">Clear it</button>
              <button type="button" className="btn-ghost !min-h-[44px]" onClick={() => setConfirming(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn-ghost !min-h-[44px]" onClick={() => setConfirming(true)} data-testid="clear-data">
            <Trash2 size={16} /> Clear saved data
          </button>
        )}
      </div>
    </Card>
  )
}
