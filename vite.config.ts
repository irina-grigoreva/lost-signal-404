import { defineConfig } from 'vite'

// base keeps asset paths correct on GitHub Pages (/lost-signal-404/)
export default defineConfig({ base: process.env.GITHUB_ACTIONS ? '/lost-signal-404/' : '/' })
