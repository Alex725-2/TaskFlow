import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const proxy = { '/api': 'http://127.0.0.1:5080' }

export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? '/TaskFlow/' : '/',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true, ...(mode !== 'demo' && { proxy }) },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, ...(mode !== 'demo' && { proxy }) },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'] },
}))
