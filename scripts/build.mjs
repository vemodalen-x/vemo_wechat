import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const app = JSON.parse(readFileSync('miniprogram/app.json', 'utf8'));
const roots = new Set(['app', ...app.pages]);
for (const route of app.pages) {
  const page = JSON.parse(readFileSync('miniprogram/' + route + '.json', 'utf8'));
  for (const component of Object.values(page.usingComponents ?? {}))
    roots.add(component.replace(/^\//, ''));
}
const localConfig = resolve('miniprogram/config.local.ts');
const client = await build({
  entryPoints: [...roots].map((route) => 'miniprogram/' + route + '.ts'),
  outdir: 'miniprogram',
  outbase: 'miniprogram',
  bundle: true,
  platform: 'neutral',
  format: 'cjs',
  target: 'es2020',
  alias: { '@mealmeet/shared': resolve('shared') },
  resolveExtensions: ['.ts', '.js', '.json'],
  metafile: true,
  plugins: [
    {
      name: 'local-cloud-env',
      setup(plugin) {
        plugin.onResolve({ filter: /^\.{1,2}\/config$/ }, () => ({
          path: existsSync(localConfig) ? localConfig : resolve('miniprogram/config.ts'),
        }));
      },
    },
  ],
});
for (const [path, output] of Object.entries(client.metafile.outputs)) {
  if (output.imports.length) throw new Error('External dependency in mini program bundle: ' + path);
}
await build({
  entryPoints: ['server/index.ts'],
  outfile: 'cloudfunctions/mealmeet/index.js',
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  external: ['wx-server-sdk'],
  resolveExtensions: ['.ts', '.js', '.json'],
});
console.log('Built ' + roots.size + ' native entries and the mealmeet cloud function.');
