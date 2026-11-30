import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works on GitHub Pages under /<repo>/ and from any sub-path.
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: true,
    // three.js alone is ~600 kB minified (the same size the CDN build used to download).
    chunkSizeWarningLimit: 800,
  },
});
