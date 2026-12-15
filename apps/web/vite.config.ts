import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  publicDir: 'static',
  build: {
    rolldownOptions: {
      input: ['index.html', '404.html'],
    },
  },
  server: {
    host: '127.0.0.1',
  },
})
