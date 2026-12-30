let scrollLockCount = 0

export function lockBodyScroll() {
  if (typeof document === 'undefined') return
  scrollLockCount += 1
  if (scrollLockCount === 1) {
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
  }
}

export function unlockBodyScroll() {
  if (typeof document === 'undefined') return
  scrollLockCount = Math.max(0, scrollLockCount - 1)
  if (scrollLockCount === 0) {
    document.body.style.overflow = ''
    document.documentElement.style.overflow = ''
  }
}
