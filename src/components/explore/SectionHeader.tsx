import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** The heading block every Explore section starts with: a small gradient icon badge, the title and an optional line of context. */
export function SectionHeader({ id, icon: Icon, title, children }: { id: string; icon?: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="max-w-3xl space-y-3">
      {Icon && (
        <span className="badge-grad flex h-11 w-11 items-center justify-center rounded-2xl text-[var(--g2)]">
          <Icon size={20} aria-hidden="true" />
        </span>
      )}
      <h2 id={id} className="text-balance font-display text-3xl font-bold tracking-[-0.035em] text-white sm:text-4xl">{title}</h2>
      {children && <div className="text-pretty text-[15px] text-slate-400 sm:text-base">{children}</div>}
    </div>
  )
}
