import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

// Version label in the 3D view: package.json version, the branch and commit it was
// built from (GitHub Actions provides GITHUB_REF_NAME / GITHUB_SHA; locally ask git)
// and the build date.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const git = cmd => { try { return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const branch = process.env.GITHUB_REF_NAME || git('git rev-parse --abbrev-ref HEAD') || 'local';
const commit = (() => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
  catch { return 'local'; }
})();

export default defineConfig({
  // Relative base so the build works on GitHub Pages under /<repo>/ and from any sub-path.
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_BRANCH__: JSON.stringify(branch),
    __APP_COMMIT__: JSON.stringify(commit),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    // three.js alone is ~600 kB minified (the same size the CDN build used to download).
    chunkSizeWarningLimit: 800,
  },
});
