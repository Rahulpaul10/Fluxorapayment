import clsx from 'clsx'
import { Check, Circle, Loader2, X } from 'lucide-react'

export type StepState = 'done' | 'active' | 'todo' | 'failed' | 'unavailable'
export interface PaymentStep { key: string; label: string; detail?: string; state: StepState }

/** A short vertical checklist. Every state passed in comes from real data (a balance, a receipt, a status), never from a timer. */
export function PaymentSteps({ steps, label }: { steps: PaymentStep[]; label: string }) {
  return (
    <ol className="space-y-2" aria-label={label} data-testid="payment-steps">
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-start gap-3" data-step={s.key} data-state={s.state}>
          <span
            className={clsx(
              'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold',
              s.state === 'done' && 'border-flux-green/50 bg-flux-green/15 text-flux-green',
              s.state === 'active' && 'border-[var(--a)]/60 bg-[var(--a)]/15 text-[var(--a)]',
              s.state === 'failed' && 'border-flux-pink/50 bg-flux-pink/15 text-flux-pink',
              (s.state === 'todo' || s.state === 'unavailable') && 'border-white/15 bg-white/5 text-slate-400',
            )}
            aria-hidden="true"
          >
            {s.state === 'done' ? <Check size={14} /> : s.state === 'active' ? <Loader2 size={14} className="animate-spin" /> : s.state === 'failed' ? <X size={14} /> : s.state === 'unavailable' ? <Circle size={12} /> : i + 1}
          </span>
          <span className="min-w-0">
            <span className={clsx('block text-sm font-semibold', s.state === 'todo' || s.state === 'unavailable' ? 'text-slate-400' : 'text-white')}>
              {s.label}
              <span className="sr-only"> ({s.state === 'done' ? 'done' : s.state === 'active' ? 'in progress' : s.state === 'failed' ? 'failed' : s.state === 'unavailable' ? 'unavailable' : 'not started'})</span>
            </span>
            {s.detail && <span className="block text-xs text-slate-400">{s.detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}
