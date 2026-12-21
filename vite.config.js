import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs: the build works from any folder (site root, sub-path or a zip on a static host).
  base: './',
  server: {
    port: 5173,
    open: false
  },
  build: {
    target: 'es2020'
  }
});
