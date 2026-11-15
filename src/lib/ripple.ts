// Material 3 风格的按压涟漪：事件委托，不需要改动各个按钮组件
const TARGETS = [
  '.button', '.small-button', '.icon-button', '.text-button', '.stage-button', 'button.hud-pill',
  '.segmented button', '.main-nav a', '.settings-jump button', '.setting-link', '.record-row',
  '.table-toggle', '.recalibrate-button',
].join(',')

if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const host = (event.target as Element | null)?.closest<HTMLElement>(TARGETS)
    if (!host || (host as HTMLButtonElement).disabled) return
    const rect = host.getBoundingClientRect()
    const size = Math.hypot(Math.max(event.clientX - rect.left, rect.right - event.clientX), Math.max(event.clientY - rect.top, rect.bottom - event.clientY)) * 2
    let layer = host.querySelector<HTMLElement>(':scope > .ripple-layer')
    if (!layer) {
      layer = document.createElement('span')
      layer.className = 'ripple-layer'
      layer.setAttribute('aria-hidden', 'true')
      host.append(layer)
    }
    const ripple = document.createElement('span')
    ripple.className = 'ripple'
    ripple.style.width = ripple.style.height = size + 'px'
    ripple.style.left = event.clientX - rect.left - size / 2 + 'px'
    ripple.style.top = event.clientY - rect.top - size / 2 + 'px'
    layer.append(ripple)
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true })
  }, { passive: true })
}
