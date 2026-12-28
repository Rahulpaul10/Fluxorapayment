import { BookOpen, ExternalLink, Github, ShieldCheck, Twitter } from 'lucide-react'
import { version } from '../../package.json'
import { Wordmark } from './Logo'

const DOCS = [
  { label: 'Arc documentation', href: 'https://docs.arc.io' },
  { label: 'Circle developer docs', href: 'https://developers.circle.com' },
  { label: 'Arc Studio', href: 'https://studio.arc.io/' },
  { label: 'Circle faucet', href: 'https://faucet.circle.com/' },
] as const

const SOCIAL = [
  { label: 'FLUXORA on GitHub', href: 'https://github.com/Rahulpaul10/Fluxorapayment', icon: Github },
  { label: 'Arc on GitHub', href: 'https://github.com/circlefin', icon: Github },
  { label: 'Circle on X', href: 'https://x.com/circle', icon: Twitter },
] as const

/** Footer: where to read more, where to follow, the app version and one plain security note. */
export function Footer({ onOpenCircle }: { onOpenCircle?: () => void }) {
  return (
    <footer className="mt-16 border-t border-white/10 pb-8 pt-10 lg:mt-20" aria-label="Site footer">
      <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="space-y-4">
          <Wordmark size={30} />
          <p className="max-w-sm text-pretty text-sm text-slate-400">One wallet, every possibility. Send, swap, bridge and get paid in USDC on Arc.</p>
          <p className="badge-grad inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold text-white">
            <span className="tabular" title={`Package version ${version}`} data-testid="app-version">v1.0 stable</span>
          </p>
        </div>
        <nav aria-label="Documentation links">
          <h2 className="label flex items-center gap-2"><BookOpen size={14} aria-hidden="true" /> Docs</h2>
          <ul className="mt-3 space-y-1">
            {DOCS.map((l) => (
              <li key={l.href}>
                <a href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[36px] items-center gap-1.5 text-sm text-slate-300 transition-colors hover:text-white">
                  {l.label} <ExternalLink size={12} aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Social links">
          <h2 className="label">Follow</h2>
          <ul className="mt-3 space-y-1">
            {SOCIAL.map((l) => (
              <li key={l.href}>
                <a href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[36px] items-center gap-2 text-sm text-slate-300 transition-colors hover:text-white">
                  <l.icon size={15} aria-hidden="true" /> {l.label}<span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <p className="mt-10 border-t border-white/10 pt-6 text-xs text-slate-400" data-testid="attribution">
        FLUXORA is an independent app built on Arc. Cross-chain transfers use Circle's CCTP V2, and USDC and EURC are issued by Circle. FLUXORA does not own or operate Circle's infrastructure.
        {onOpenCircle && (
          <>
            {' '}
            <button type="button" onClick={onOpenCircle} className="font-semibold text-[var(--g2)] underline-offset-2 hover:underline">See the Circle products FLUXORA uses</button>.
          </>
        )}
      </p>
      <p className="mt-4 flex items-start gap-2 text-xs text-slate-400">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-flux-green" aria-hidden="true" />
        <span>
          Security: FLUXORA never asks for your private key or seed phrase. Every transaction is signed in your own wallet. Arc mainnet moves real funds and transactions cannot be reversed, so check each prompt before you approve it.
        </span>
      </p>
    </footer>
  )
}
