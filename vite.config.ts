import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'production-csp',
      apply: 'build',
      transformIndexHtml(html) {
        return html.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'")
          .replace(' ws://127.0.0.1:5173', '')
      },
    },
  ],
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    watch: { ignored: ['**/release/**', '**/.checks/**'] },
  },
  build: {
    target: 'es2022',
    license: { fileName: 'licenses/frontend.md' },
    rollupOptions: {
      output: {
        manualChunks: {
          markdown: ['react-markdown', 'remark-gfm'],
          motion: ['framer-motion'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
})
