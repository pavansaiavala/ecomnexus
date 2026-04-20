import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3001,
    proxy: {
      '/api': 'http://localhost:8001',
      '/django-admin': 'http://localhost:8001',
    },
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
})
