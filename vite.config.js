import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    target: 'chrome80',
    rollupOptions:{output:{
      entryFileNames:'[name]-[hash].js',
      chunkFileNames:'[name]-[hash].js',
    }},
    // Load the renderer only after the controls are interactive.
    modulePreload: false,
  },
})
