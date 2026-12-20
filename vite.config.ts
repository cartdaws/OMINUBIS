import { defineConfig } from 'vite'

// Keep the renderer cacheable across simulation and UI releases.
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/three/build/three.core')) return 'geometry'
          if (id.includes('/three/build/')) return 'webgl'
        },
      },
    },
  },
})
