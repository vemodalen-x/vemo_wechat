import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read = (path) => readFileSync('miniprogram/' + path, 'utf8');
const parse = (path) => JSON.parse(read(path));
const app = parse('app.json');
let launched;
runInNewContext(read('app.js'), {
  App(def) {
    launched = def;
  },
});
assert.equal(typeof launched.onLaunch, 'function');
for (const tab of app.tabBar.list) assert(app.pages.includes(tab.pagePath));
const components = new Set();
let bindings = 0;
function check(route, kind) {
  let definition;
  runInNewContext(read(route + '.js'), {
    [kind](def) {
      definition = def;
    },
  });
  assert(definition, route);
  for (const match of read(route + '.wxml').matchAll(/\b(?:bind|catch):?[\w-]+="([\w]+)"/g)) {
    assert.equal(
      typeof (definition.methods ?? definition)[match[1]],
      'function',
      route + ' → ' + match[1],
    );
    bindings++;
  }
  for (const comp of Object.values(parse(route + '.json').usingComponents ?? {}))
    components.add(comp.replace(/^\//, ''));
}
for (const page of app.pages) check(page, 'Page');
for (const component of components) check(component, 'Component');
console.log(
  'Registered ' +
    app.pages.length +
    ' pages and ' +
    components.size +
    ' component, verified ' +
    bindings +
    ' template bindings.',
);
