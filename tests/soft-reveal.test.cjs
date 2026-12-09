const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function reveal({ reduced = false, supported = true } = {}) {
  const element = { dataset: {} }, effects = [];
  let intersect, preferenceChange, disconnects = 0;
  const media = { matches: reduced, addEventListener(_event, fn) { preferenceChange = fn; }, removeEventListener() {} };
  const observer = class { constructor(fn) { intersect = fn; } observe() {} disconnect() { disconnects++; } };
  const windowMock = { matchMedia: () => media };
  if (supported) windowMock.IntersectionObserver = observer;
  const previousWindow = global.window, previousObserver = global.IntersectionObserver;
  global.window = windowMock;
  global.IntersectionObserver = observer;
  const filename = path.resolve(__dirname, '../src/components/ui/SoftReveal.tsx');
  const loaded = new Module(filename, module);
  loaded.paths = module.paths;
  const realRequire = loaded.require.bind(loaded);
  loaded.require = name => name === 'react' ? { useRef: () => ({ current: element }), useEffect: fn => effects.push(fn) } : realRequire(name);
  loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
  loaded.exports.SoftReveal({ children: 'Visible content' });
  const stop = effects[0]();
  const cleanup = () => {
    stop?.();
    if (previousWindow === undefined) delete global.window; else global.window = previousWindow;
    if (previousObserver === undefined) delete global.IntersectionObserver; else global.IntersectionObserver = previousObserver;
  };
  return { element, media, enter: () => intersect([{ isIntersecting: true }]), change: () => preferenceChange(), disconnects: () => disconnects, cleanup };
}

test('reduced-motion and unsupported browsers keep content immediately visible', () => {
  for (const options of [{ reduced: true }, { supported: false }]) {
    const mounted = reveal(options);
    assert.equal(mounted.element.dataset.reveal, undefined);
    mounted.cleanup();
  }
});

test('scroll reveal runs once and stops hiding content when reduced motion is enabled', () => {
  const mounted = reveal();
  assert.equal(mounted.element.dataset.reveal, 'waiting');
  mounted.enter();
  assert.equal(mounted.element.dataset.reveal, 'visible');
  assert.equal(mounted.disconnects(), 1);
  mounted.cleanup();
  const changed = reveal();
  changed.media.matches = true;
  changed.change();
  assert.equal(changed.element.dataset.reveal, 'visible');
  changed.cleanup();
});
