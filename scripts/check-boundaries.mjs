import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path/posix';
import ts from 'typescript';

const files = ['shared', 'server', 'miniprogram'].flatMap((root) =>
  readdirSync(root, { recursive: true })
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => name.endsWith('.ts'))
    .map((name) => join(root, name)),
);
const graph = new Map();
for (const file of files) {
  const imports = ts.preProcessFile(readFileSync(file, 'utf8'), true, true).importedFiles;
  const deps = [];
  for (const { fileName } of imports) {
    const dep = fileName.startsWith('.')
      ? normalize(join(dirname(file), fileName))
      : fileName.replace('@mealmeet/shared/', 'shared/');
    const forbidden =
      (file.startsWith('shared/') && !dep.startsWith('shared/')) ||
      (file.startsWith('miniprogram/') && !/^(shared|miniprogram)\//.test(dep)) ||
      (file.startsWith('miniprogram/view-models/') &&
        /miniprogram\/(platform|pages)\/|services\/api$/.test(dep)) ||
      (file.startsWith('server/') && dep.startsWith('miniprogram/')) ||
      (file.startsWith('server/domain/') && !/^(shared\/|server\/(domain\/|errors$))/.test(dep)) ||
      (file.startsWith('server/application/') &&
        !/^(server\/(application\/|domain\/|errors$|validation$)|shared\/)/.test(dep));
    if (forbidden) throw new Error(file + ' imports ' + fileName);
    if (files.includes(dep + '.ts')) deps.push(dep + '.ts');
  }
  graph.set(file, deps);
}
const visited = new Set();
function visit(file, path) {
  if (path.includes(file)) throw new Error('Import cycle: ' + [...path, file].join(' → '));
  if (visited.has(file)) return;
  for (const dep of graph.get(file)) visit(dep, [...path, file]);
  visited.add(file);
}
for (const file of files) visit(file, []);
console.log('Checked architecture boundaries and import cycles in ' + files.length + ' files.');
