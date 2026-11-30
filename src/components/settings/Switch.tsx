/** An on/off switch with a 44px-high tap target. */
export function Switch({ checked, onChange, label, testId }: { checked: boolean; onChange: (on: boolean) => void; label: string; testId?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className="-my-1 flex min-h-[44px] shrink-0 items-center"
    >
      <span className={`relative h-8 w-14 rounded-full transition-colors ${checked ? 'bg-[var(--a)]' : 'bg-white/20'}`}>
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-[#ffffff] transition-all ${checked ? 'left-7' : 'left-1'}`} />
      </span>
    </button>
  )
}
