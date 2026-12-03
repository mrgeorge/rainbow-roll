import { cpSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Serve basic-pitch's model weights (~900 KB) as static files: tf.js fetches model.json and
// its weight shard at runtime. Copied into public/ (gitignored) for both dev and build.
function basicPitchModel(): Plugin {
  return {
    name: 'basic-pitch-model',
    buildStart() {
      cpSync('node_modules/@spotify/basic-pitch/model', 'public/basic-pitch', { recursive: true })
    },
  }
}

// Dev-server workaround: TF.js's HashTable has a method named `import(keys, values)`, and
// Vite's dev import rewriting mistakes it for a dynamic import() and breaks the bundle.
// Spell it as a computed key while pre-bundling (same behaviour). Builds are unaffected.
const tfjsImportMethodFix = {
  name: 'tfjs-import-method-fix',
  transform(code: string, id: string) {
    if (id.includes('@tensorflow') && code.includes('async import(')) {
      return code.replaceAll('async import(', 'async ["import"](')
    }
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), basicPitchModel()],
  optimizeDeps: {
    // Pre-bundle the lazily imported engine at startup (avoids a reload on first use).
    include: ['@spotify/basic-pitch', '@tensorflow/tfjs'],
    rolldownOptions: { plugins: [tfjsImportMethodFix] },
  },
  // The in-browser engine chunk is mostly TensorFlow.js (~260 KB gzipped); it's
  // lazy-loaded on first transcription, so its size doesn't affect page load.
  build: {
    chunkSizeWarningLimit: 1200,
    // Never inline scripts (e.g. the recorder's AudioWorklet) as data: URLs; the hosted
    // demo's CSP only runs scripts served from its own origin.
    assetsInlineLimit: (file) => (file.endsWith('.js') ? false : undefined),
  },
  server: {
    // Forward API calls to the FastAPI backend so the browser has no CORS fuss.
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
