import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths so the build works from any folder / GitHub Pages sub-path
  build: { target: 'es2020', sourcemap: false },
  server: { port: 5173 },
});
