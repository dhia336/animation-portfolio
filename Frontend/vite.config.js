import path from 'path'
import { fileURLToPath } from 'url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@root': path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
    }
  },
  server: {
    fs: {
      allow: ['..']
    }
  }
})
