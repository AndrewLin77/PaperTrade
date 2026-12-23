// Builds the two price Lambdas into dist/<function>/index.mjs: each one file with every package bundled
// in (the AWS SDK too, so its version is the one tested here, not whatever the runtime ships). The deploy
// workflow zips each folder and uploads it. load-prices also gets the RDS certificate bundle, which its
// DATABASE_URL names (sslrootcert=/var/task/rds-ca.pem) so the connection is verify-full.
import { build } from 'esbuild';
import { copyFile, rm } from 'node:fs/promises';

const functions = { 'fetch-prices': 'src/handlers/fetchPrices.ts', 'load-prices': 'src/handlers/loadPrices.ts' };

await rm('dist', { recursive: true, force: true });
for (const [name, entry] of Object.entries(functions)) {
  await build({
    entryPoints: [entry],
    outfile: `dist/${name}/index.mjs`,
    bundle: true,
    platform: 'node',
    target: 'node24',
    format: 'esm',
    minify: true,
    // A separate .map file; NODE_OPTIONS=--enable-source-maps (set by Terraform) uses it in stack traces.
    sourcemap: true,
    // pg can use the native libpq binding if installed; it is not, and must not be looked for.
    external: ['pg-native'],
    // Some bundled packages are CommonJS and call require() for Node's own modules.
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
    logLevel: 'warning',
  });
  console.log(`Built dist/${name}/index.mjs`);
}
await copyFile('certs/rds-global-bundle.pem', 'dist/load-prices/rds-ca.pem');
console.log('Copied the RDS certificate bundle to dist/load-prices/rds-ca.pem');
