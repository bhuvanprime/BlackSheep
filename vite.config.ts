import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Served from the domain root on Cloudflare Pages. The GitHub Pages
  // workflow sets BASE_PATH=/BlackSheep/ for its sub-folder address.
  base: process.env.BASE_PATH || '/',
  build: {
    rolldownOptions: {
      // Two pages: the game, and the password-protected word editor.
      input: {
        main: 'index.html',
        admin: 'admin.html',
      },
    },
  },
})
