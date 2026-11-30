import { ConnectKitButton } from 'connectkit'
import { useAccount, useDisconnect } from 'wagmi'
import { LogOut, Plug, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { ARC_CHAIN_ID, explorerAddress, isSupportedChain, networkById } from '@/config/networks'
import { walletConnectEnabled } from '@/config/wallet'
import { useArcWallet, useConnectWallet } from '@/hooks/useWallet'
import { setAutoReconnect, useAutoReconnect } from '@/lib/preferences'
import { Card, CopyButton, ExplorerLink, Notice, Row } from '@/components/ui'
import { Switch } from './Switch'

/** Wallet connection: what is connected, how to connect or leave, and how the app reconnects. All values come from the wallet itself. */
export function WalletSettings() {
  const { address, isConnected, chainId, onArc, switchToArc, switching } = useArcWallet()
  const { connector } = useAccount()
  const { disconnect } = useDisconnect()
  const { metamaskInstalled } = useConnectWallet()
  const autoReconnect = useAutoReconnect()
  const network = networkById(chainId)

  return (
    <Card className="space-y-4">
      <div>
        <p className="label">Wallet</p>
        <h2 className="mt-1 font-display text-xl font-semibold text-white">Connection</h2>
      </div>

      {isConnected && address ? (
        <>
          <div className="glass-inner rounded-2xl p-3.5">
            <p className="label">Connected address</p>
            <p className="mt-1.5 break-all font-mono text-[13px] text-white" data-testid="settings-address">{address}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <CopyButton value={address} label="Copy address" className="!min-h-[44px]" />
              <ExplorerLink href={explorerAddress(chainId && isSupportedChain(chainId) ? chainId : ARC_CHAIN_ID, address)}>View on explorer</ExplorerLink>
            </div>
          </div>
          <div className="divide-y divide-white/5">
            <Row label="Wallet" value={connector?.name ?? 'Wallet'} />
            <Row label="Network" value={network ? `${network.name} (chain ${network.id})` : `Unsupported (chain ${chainId ?? 'unknown'})`} />
          </div>
          {!onArc && (
            <Notice tone="warn">
              Your wallet is not on Arc. Send, Swap and Pay need Arc; Bridge works from the other listed networks.
            </Notice>
          )}
          <div className="flex flex-wrap gap-2">
            {!onArc && (
              <button
                type="button"
                className="btn-primary !min-h-[44px]"
                disabled={switching}
                onClick={() => void switchToArc().catch(() => toast.error('Network switch was cancelled or failed.'))}
              >
                <Zap size={16} /> {switching ? 'Check your wallet…' : 'Switch to Arc'}
              </button>
            )}
            <button type="button" className="btn-ghost !min-h-[44px]" onClick={() => disconnect()}>
              <LogOut size={16} /> Disconnect
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-400">No wallet is connected. Connect one to send, swap, bridge and pay.</p>
          <ConnectKitButton.Custom>
            {({ show, isConnecting }) => (
              <button type="button" className="btn-primary !min-h-[44px]" onClick={show} disabled={isConnecting}>
                <Plug size={16} /> {isConnecting ? 'Connecting…' : 'Connect wallet'}
              </button>
            )}
          </ConnectKitButton.Custom>
        </>
      )}

      <div className="divide-y divide-white/5 border-t border-white/5 pt-1">
        <Row label="MetaMask in this browser" value={metamaskInstalled ? 'Detected' : 'Not detected'} />
        <Row label="WalletConnect" value={walletConnectEnabled ? 'On' : 'Off (no project id set)'} />
      </div>

      <div className="flex items-start justify-between gap-3 border-t border-white/5 pt-4">
        <div>
          <h3 className="font-display text-base font-semibold text-white">Reconnect automatically</h3>
          <p className="text-sm text-slate-400">Reconnect the wallet you used last when FLUXORA opens. Turn this off on a shared computer. Takes effect the next time the app loads.</p>
        </div>
        <Switch checked={autoReconnect} label="Reconnect automatically" onChange={setAutoReconnect} testId="reconnect-toggle" />
      </div>
    </Card>
  )
}
