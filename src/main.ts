import { createLostSignal } from './lostSignal'

const hero = document.getElementById('hero') as HTMLElement
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const art = createLostSignal(
  hero,
  document.getElementById('grid') as HTMLCanvasElement,
  document.getElementById('digits') as HTMLCanvasElement,
  { reduced },
)
art.setRunning(!reduced)
document.addEventListener('visibilitychange', () => art.setRunning(!document.hidden && !reduced))
addEventListener('pagehide', () => art.dispose())

// Theme switch: dark by default, a saved choice wins
const KEY = 'lost-signal-404-theme'
const toggle = document.getElementById('theme') as HTMLButtonElement
let light = localStorage.getItem(KEY) === 'light'
function show() {
  const name = light ? 'light' : 'dark'
  document.documentElement.dataset.theme = name
  document.documentElement.style.colorScheme = name
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#ffffff' : '#061226')
  toggle.setAttribute('aria-checked', String(light))
  toggle.setAttribute('aria-label', light ? 'Switch to the dark scene' : 'Switch to the light scene')
  toggle.textContent = light ? 'Light' : 'Dark'
}
show()
toggle.addEventListener('click', () => {
  light = !light
  localStorage.setItem(KEY, light ? 'light' : 'dark')
  show()
})
