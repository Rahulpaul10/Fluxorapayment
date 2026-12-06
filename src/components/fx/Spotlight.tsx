import { useEffect, useRef } from 'react'

/** A soft violet glow that follows the cursor. Mouse and pen only, off for reduced motion, moved with transform. */
export function Spotlight() {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fine = window.matchMedia('(pointer: fine)').matches
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!fine || calm) return
    let raf = 0
    let x = 0
    let y = 0
    const paint = () => {
      raf = 0
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`
    }
    const move = (e: PointerEvent) => {
      x = e.clientX
      y = e.clientY
      el.classList.add('on')
      if (!raf) raf = requestAnimationFrame(paint)
    }
    const leave = () => el.classList.remove('on')
    window.addEventListener('pointermove', move, { passive: true })
    document.documentElement.addEventListener('pointerleave', leave)
    return () => {
      window.removeEventListener('pointermove', move)
      document.documentElement.removeEventListener('pointerleave', leave)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  return <div ref={ref} className="spotlight" aria-hidden="true" />
}

/** The slow animated gradient mesh behind every page. */
export function MeshBackground() {
  return (
    <div className="mesh-bg" aria-hidden="true">
      <span className="m1" />
      <span className="m2" />
      <span className="m3" />
    </div>
  )
}
