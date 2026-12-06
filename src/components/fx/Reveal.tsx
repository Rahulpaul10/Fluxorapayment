import { useEffect, useRef, type ElementType, type ReactNode } from 'react'
import clsx from 'clsx'

/**
 * Fade-up on scroll. The element starts hidden and gets the `in` class the first time it enters the viewport.
 * `index` staggers siblings (60ms apart, capped). Only opacity and transform change, so it never reflows the page.
 */
export function Reveal({ children, index = 0, as, className }: { children: ReactNode; index?: number; as?: ElementType; className?: string }) {
  const Tag: ElementType = as ?? 'div'
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      el.classList.add('in')
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          el.classList.add('in')
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <Tag ref={ref} className={clsx('reveal', className)} style={{ transitionDelay: `${Math.min(index, 8) * 60}ms` }}>
      {children}
    </Tag>
  )
}
