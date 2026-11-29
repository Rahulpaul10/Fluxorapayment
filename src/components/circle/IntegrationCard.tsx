import clsx from 'clsx'
import { ArrowUpRight, Ban, CircleDashed, Coins, Fuel, KeyRound, Link2, Network, Bot, Waypoints, FlaskConical, CheckCircle2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { STATUS_LABEL, type Integration, type IntegrationStatus } from '@/lib/circleIntegrations'
import type { View } from '@/lib/router'
import { TokenIcon } from '@/components/ui'
import { USDC } from '@/lib/tokens'

const STATUS_STYLE: Record<IntegrationStatus, { tone: string; icon: ReactNode }> = {
  live: { tone: 'border-flux-green/40 bg-flux-green/10 text-flux-green', icon: <CheckCircle2 size={13} aria-hidden="true" /> },
  testnet: { tone: 'border-amber-300/40 bg-amber-300/10 text-amber-200', icon: <FlaskConical size={13} aria-hidden="true" /> },
  'not-applicable': { tone: 'border-white/15 bg-white/5 text-slate-300', icon: <Ban size={13} aria-hidden="true" /> },
  'needs-credentials': { tone: 'border-amber-300/40 bg-amber-300/10 text-amber-200', icon: <KeyRound size={13} aria-hidden="true" /> },
  'not-integrated': { tone: 'border-white/15 bg-white/5 text-slate-300', icon: <CircleDashed size={13} aria-hidden="true" /> },
}

/** Arc's own logo, exactly as arc.io serves it. Only Arc and USDC have official marks here; the other products get a plain icon, never an invented logo. */
const ARC_LOGO = { light: 'https://cdn.prod.website-files.com/685311a976e7c248b5dfde95/688f6e47d217527a8db50637_logo.webp', dark: 'https://cdn.prod.website-files.com/685311a976e7c248b5dfde95/688f6e47eca8d8e359537b5f_logo-ondark.svg' }
const PLAIN = { gateway: Waypoints, paymaster: Fuel, nanopayments: Coins, agent: Bot, cctp: Link2 } as const

function Mark({ id }: { id: Integration['id'] }) {
  const [arcFailed, setArcFailed] = useState(false)
  if (id === 'usdc') return <TokenIcon token={USDC} size={28} />
  if (id === 'arc') {
    return arcFailed ? (
      <Network size={20} className="text-slate-300" aria-hidden="true" />
    ) : (
      <img src={ARC_LOGO.light} alt="" width={36} height={20} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setArcFailed(true)} className="h-5 w-9 object-contain" data-testid="arc-logo" />
    )
  }
  const Icon = PLAIN[id]
  return <Icon size={20} className="text-slate-300" aria-hidden="true" />
}

export function StatusPill({ status }: { status: IntegrationStatus }) {
  const s = STATUS_STYLE[status]
  return (
    <span className={clsx('inline-flex min-h-[24px] items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold', s.tone)} data-testid="integration-status" data-status={status}>
      {s.icon} {STATUS_LABEL[status]}
    </span>
  )
}

export function IntegrationCard({ item, facts, navigate }: { item: Integration; facts?: ReactNode; navigate: (v: View) => void }) {
  return (
    <li className="glass flex h-full flex-col gap-3 rounded-3xl p-4" data-testid="integration-card" data-id={item.id}>
      <div className="flex items-center gap-3">
        <span className={clsx('flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 p-1.5', item.id === 'arc' ? 'bg-[#ffffff]' : 'bg-white/5')} aria-hidden="true">
          <Mark id={item.id} />
        </span>
        <h3 className="min-w-0 flex-1 font-display text-lg font-semibold text-white">{item.name}</h3>
        <StatusPill status={item.status} />
      </div>
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="label !text-[10px]">What it does</dt>
          <dd className="mt-0.5 text-slate-300">{item.does}</dd>
        </div>
        <div>
          <dt className="label !text-[10px]">How FLUXORA uses it</dt>
          <dd className="mt-0.5 text-slate-300">{item.usage}</dd>
        </div>
        <div>
          <dt className="label !text-[10px]">Status</dt>
          <dd className="mt-0.5 text-slate-300" data-testid="status-note">{item.statusNote}</dd>
        </div>
      </dl>
      {facts}
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        {item.open && (
          <button type="button" className="btn-ghost !min-h-[44px] gap-1.5 text-sm" onClick={() => navigate(item.open!.view)}>
            {item.open.label}
          </button>
        )}
        <a href={item.docs.url} target="_blank" rel="noopener noreferrer" className="btn-ghost !min-h-[44px] gap-1.5 text-sm">
          {item.docs.label} <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </div>
    </li>
  )
}
