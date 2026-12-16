# Lost Signal 404

A volumetric particle 404 that reconstructs itself, wired into a routed data grid.

![Lost Signal 404 preview](preview.gif)

| Dark | Light |
|---|---|
| ![Dark theme](preview.png) | ![Light theme](preview-light.png) |

![WebGL](https://img.shields.io/badge/WebGL-0b1d3a?style=flat-square) ![Canvas 2D](https://img.shields.io/badge/Canvas%202D-0b1d3a?style=flat-square) ![GSAP](https://img.shields.io/badge/GSAP-0b1d3a?style=flat-square) ![MIT](https://img.shields.io/badge/MIT-eef84b?style=flat-square)

**[Live demo →](https://irina-grigoreva.github.io/lost-signal-404/)**

A volumetric particle 404 that reconstructs itself and is wired into a routed data grid. Raw WebGL draws the digits, Canvas 2D draws the grid and GSAP times the sequence. Built for an error-page hero.

## Features

- One `Points` draw and one `Lines` draw in raw WebGL, no three.js
- The pointer wakes the particles; signals along routes wake them too
- Adaptive quality for phones and weak devices
- 2D fallback when WebGL is unavailable
- Dark and light themes with a switch in the demo

## Quick start

```bash
npm install
npm run dev      # demo at http://localhost:5173
npm run build    # type-check + production build
```

## Usage

```html
<section id="hero" style="position: relative">
  <canvas id="grid"></canvas>
  <canvas id="digits"></canvas>
  <!-- your copy and button -->
</section>
```

```ts
import { createLostSignal } from './lostSignal'

const art = createLostSignal(
  document.getElementById('hero') as HTMLElement,
  document.getElementById('grid') as HTMLCanvasElement,
  document.getElementById('digits') as HTMLCanvasElement,
  { reduced: matchMedia('(prefers-reduced-motion: reduce)').matches },
)
art.setRunning(true)
addEventListener('pagehide', () => art.dispose())
```

See `index.html` for the CSS that stacks the canvases.

## Options

| Option | Type | Description |
|---|---|---|
| `reduced` | `boolean` | Draw the finished 404 once, without motion |

**API:** `setRunning(on)`, `setReduced(on)`, `dispose()`

## Accessibility and performance

- One still frame for `prefers-reduced-motion`
- Pauses with `setRunning(false)`
- Adaptive quality; 2D fallback without WebGL

## Browser support

Current Chrome, Edge, Firefox and Safari. A WebGL-capable browser is required.

## Project structure

- `src/lostSignal/index.ts`: entry and timeline
- `src/lostSignal/gl.ts`: WebGL renderer
- `src/lostSignal/grid.ts`: routed grid
- `src/lostSignal/digits.ts`: particle digits
- `index.html`, `vite.config.ts`, `tsconfig.json`: demo setup

## License

[MIT](LICENSE) © Irina Grigoreva.

More work: [irina-grigoreva.dev](https://irina-grigoreva.dev)
