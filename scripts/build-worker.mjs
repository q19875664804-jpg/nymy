import esbuild from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('dist-worker', { recursive: true });
await esbuild.build({
  entryPoints: ['src/worker/index.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  outfile: 'dist-worker/worker.js',
  external: ['cloudflare:workers'],
  conditions: ['worker', 'browser', 'import', 'default'],
  mainFields: ['module', 'main'],
  logLevel: 'info',
  minify: true
});
console.log('Built dist-worker/worker.js cleanly.');
