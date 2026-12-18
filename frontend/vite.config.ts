import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'html-seo',
      transformIndexHtml(html) {
        const site = (process.env.VITE_SITE_URL || '').replace(/\/$/, '')
        if (!site) return html
        const tags = [
          `    <link rel="canonical" href="${site}/" />`,
          `    <meta property="og:url" content="${site}/" />`,
        ].join('\n')
        return html.replace(
          '    <meta name="robots"',
          tags + '\n    <meta name="robots"',
        )
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    // mediabunny/compression is lazy-loaded on user action (see UploadPage)
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (
            id.includes('react-router') ||
            id.includes('react-dom') ||
            id.includes('/react/')
          )
            return 'vendor-react'
          if (id.includes('@tanstack')) return 'vendor-query'
          if (
            id.includes('@base-ui') ||
            id.includes('lucide-react') ||
            id.includes('motion')
          )
            return 'vendor-ui'
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
})
