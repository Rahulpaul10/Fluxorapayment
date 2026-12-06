import { useEffect, useRef, useState } from 'react'

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Counts from the previous value to the new one (about 0.9s on the first value, 0.4s after that).
 * With reduced motion it shows the number straight away. Always renders the real value once the animation ends.
 */
export function CountUp({ value, format = (n: number) => Math.round(n).toLocaleString() }: { value: number; format?: (n: number) => string }) {
  const calm = reduced()
  const [shown, setShown] = useState(0)
  const from = useRef(0)
  const first = useRef(true)

  useEffect(() => {
    if (calm) return
    const start = from.current
    const span = first.current ? 900 : 400
    first.current = false
    const t0 = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / span)
      const eased = 1 - Math.pow(1 - p, 3)
      const v = start + (value - start) * eased
      from.current = v
      setShown(v)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, calm])

  return <span className="tabular">{format(calm ? value : shown)}</span>
}
