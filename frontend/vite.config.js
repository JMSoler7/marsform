import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import planeta from './vite-planeta.js'
import pwa from './vite-pwa.js'

export default defineConfig({
  plugins: [react(), planeta(), pwa()],
  server: {
    port: 5173,
    host: '0.0.0.0',
    allowedHosts: ['localhost', 'frontend'],
    proxy: {
      '/api': {
        target: 'http://backend:8000',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://backend:8000',
        ws: true,
      }
    }
  }
})