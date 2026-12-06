import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'

/** Small icon-only copy button: the icon turns into a checkmark for a moment after a successful copy. */
export function CopyIconButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false)
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      aria-label={done ? 'Copied' : label}
      title={done ? 'Copied' : label}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
      onClick={() => {
        navigator.clipboard
          .writeText(value)
          .then(() => {
            setDone(true)
            window.clearTimeout(timer.current)
            timer.current = window.setTimeout(() => setDone(false), 1600)
          })
          .catch(() => toast.error('Copy failed. Select the text and copy it manually.'))
      }}
    >
      {done ? <Check size={15} className="text-flux-green" aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      <span className="sr-only" role="status">{done ? 'Copied' : ''}</span>
    </button>
  )
}
