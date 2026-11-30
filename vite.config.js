import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages under /<repo>/ and from any sub-path.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
