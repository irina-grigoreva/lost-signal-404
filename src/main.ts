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
