import fs from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

function keepDistGitkeep() {
  return {
    name: 'keep-dist-gitkeep',
    closeBundle() {
      const target = path.resolve(import.meta.dirname, 'dist', '.gitkeep')
      fs.mkdirSync(path.dirname(target), { recursive: true })
      if (!fs.existsSync(target)) fs.writeFileSync(target, '\n')
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), keepDistGitkeep()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/healthz': 'http://127.0.0.1:8080',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
