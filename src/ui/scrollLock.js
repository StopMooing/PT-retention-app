import { useEffect } from 'react'

/* While a sheet, photo or full-screen layer is open, the page behind it can't scroll. Without
   this an iPhone sometimes hands the first swipe to the hidden page (its scroll bar shows)
   and the layer only scrolls once that stops. Counted, so layers can stack and close in any
   order. */
let scrollLocks = 0
export function useScrollLock(active = true) {
  useEffect(() => {
    if (!active) return
    scrollLocks += 1
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    return () => {
      scrollLocks -= 1
      if (scrollLocks === 0) {
        document.documentElement.style.overflow = ''
        document.body.style.overflow = ''
      }
    }
  }, [active])
}
