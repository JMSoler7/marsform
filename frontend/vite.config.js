import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import planeta from './vite-planeta.js'

export default defineConfig({
  plugins: [react(), planeta()],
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