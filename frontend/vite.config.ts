import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // src/main.tsx registers /sw.js itself
      injectRegister: false,
      includeAssets: ['favicon.ico', 'robots.txt'],
      manifest: {
        name: 'Daily Journal',
        short_name: 'Journal',
        description: 'Personal daily journal app',
        theme_color: '#404E3B',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      // Our own service worker (src/sw.ts): the same app-shell precache as before, plus Web Push.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        // App shell only. Never cache /api responses: they hold decrypted journal entries, and the only
        // journal data kept on the device is the outbox of unsynced edits (src/sync).
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
      },
    })
  ],
  // Served from the root of the backend's origin
  base: '/',
  server: {
    // FRONTEND_PORT / BACKEND_PORT come from .worktree.env when several worktrees run at once
    port: Number(process.env.FRONTEND_PORT) || 3000,
    strictPort: Boolean(process.env.FRONTEND_PORT),
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: process.env.VITE_API_BACKEND_URL?.includes('backend:')
          ? 'http://backend:8000'
          : `http://localhost:${process.env.BACKEND_PORT || 8000}`,
        changeOrigin: true,
      },
    },
  },
})

