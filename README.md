# Lost Signal 404

A volumetric particle 404 that reconstructs itself, wired into a routed data grid. Raw WebGL for the digits, Canvas 2D for the grid, GSAP for the timing. Built for an error page hero.

![preview](preview.png)

## Features
- One Points draw and one Lines draw (raw WebGL), no three.js
- Pointer wake disturbs the particles; signals along routes wake them
- Adaptive quality (mobile / weak devices)
- 2D fallback when WebGL is unavailable

## Quick start
```bash
npm install
npm run dev      # demo at http://localhost:5173
npm run build    # type-check + production build
```

## Usage
See `index.html` and `src/main.ts`: create two canvases inside your hero element, then `createLostSignal(hero, gridCanvas, digitsCanvas, { reduced })`; call `setRunning(false)` to pause and `dispose()` on teardown.

## License
See [LICENSE](LICENSE).
