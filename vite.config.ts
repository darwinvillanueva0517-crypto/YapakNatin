import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'precache-scrapbook',
      apply: 'build',
      async writeBundle(options, bundle) {
        if (!options.dir) return
        const worker = join(options.dir, 'sw.js')
        const source = await readFile('public/sw.js', 'utf8')
        const assets = Object.keys(bundle)
          .filter((file) => file.endsWith('.js') || file.endsWith('.css'))
          .map((file) => '/' + file)
        await writeFile(worker, source.replace('/* build assets */', JSON.stringify(assets).slice(1, -1)))
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/leaflet') || id.includes('node_modules\\leaflet')) {
            return 'leaflet';
          }
          if (id.includes('node_modules/@supabase') || id.includes('node_modules\\@supabase')) {
            return 'supabase';
          }
          if (
            id.includes('node_modules/html-to-image') ||
            id.includes('node_modules\\html-to-image')
          ) {
            return 'export';
          }
          if (id.includes('phProvinces.json')) {
            return 'ph-provinces';
          }
        },
      },
    },
  },
})
