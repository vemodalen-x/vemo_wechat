import { chmodSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const platform = { linux: 'linux', darwin: 'mac', win32: 'windows' }[process.platform];
if (!platform) throw new Error('该平台缺少 wcc / wcsc，请使用 Linux、macOS 或 Windows。');
const root = resolve('miniprogram');
const paths = readdirSync(root, { recursive: true }).map((file) => file.replaceAll('\\', '/'));
const templates = paths.filter((p) => p.endsWith('.wxml')).sort();
const styles = paths.filter((p) => p.endsWith('.wxss')).sort();
const components = styles.filter((p) => p.startsWith('components/'));
const definitions = [];
for (const template of templates) {
  const json = JSON.parse(readFileSync(resolve(root, template.replace(/\.wxml$/, '.json')), 'utf8'));
  const tags = Object.keys(json.usingComponents ?? {});
  if (tags.length) definitions.push([template, tags.length, ...tags]);
}
function compile(name, args) {
  const binary = resolve(
    'node_modules/miniprogram-compiler/bin',
    platform,
    name + (platform === 'windows' ? '.exe' : ''),
  );
  if (platform !== 'windows') chmodSync(binary, statSync(binary).mode | 0o100);
  const p = spawnSync(binary, args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (p.error) throw p.error;
  if (p.status !== 0 || !p.stdout.trim()) throw new Error(name + ' compilation failed: ' + p.stderr);
}
compile('wcc', ['-cc', [definitions.length, ...definitions.flat()].join(' '), ...templates]);
compile('wcsc', [
  '-db',
  '-pc',
  String(components.length),
  ...components,
  ...styles.filter((p) => !components.includes(p)),
]);
console.log(
  'Compiled ' + templates.length + ' WXML and ' + styles.length + ' WXSS files with wcc / wcsc.',
);
