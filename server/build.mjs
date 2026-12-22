// Production build: bundles the server and @papertrade/shared into plain JavaScript in dist/, so
// production runs `node dist/index.js` without tsx or TypeScript. npm packages stay external and are
// installed in the image with `npm ci --omit=dev`; SQL migrations are copied next to applySchema.js.
import { build } from 'esbuild';
import { cp, readFile, rm } from 'node:fs/promises';

const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
const external = Object.keys(pkg.dependencies).filter((name) => !name.startsWith('@papertrade/'));

await rm('dist', { recursive: true, force: true });
await build({
  entryPoints: { index: 'src/index.ts', applySchema: 'src/db/applySchema.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  sourcemap: true,
  external,
  logLevel: 'info',
});
await cp('src/db/migrations', 'dist/migrations', { recursive: true });
console.log('Copied SQL migrations to dist/migrations');
