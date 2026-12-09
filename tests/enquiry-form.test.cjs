const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

// Exercise the actual submit handler and rendered feedback without sending messages.
function mount(props = {}) {
  const values = [], refs = [], effects = [];
  let cursor = 0, refCursor = 0, nodes = [];
  const react = {
    useId: () => 'test-enquiry',
    useState(initial) {
      const index = cursor++;
      if (!(index in values)) values[index] = initial;
      return [values[index], next => { values[index] = typeof next === 'function' ? next(values[index]) : next; }];
    },
    useRef(initial) { const index = refCursor++; return refs[index] ||= { current: initial }; },
    useEffect: fn => effects.push(fn)
  };
  const filename = path.resolve(__dirname, '../src/components/sections/EnquiryForm.tsx');
  const loaded = new Module(filename, module);
  loaded.paths = module.paths;
  const requireReal = loaded.require.bind(loaded);
  loaded.require = name => name === 'react' ? react : name === 'next/link' ? { __esModule: true, default: 'a' } : requireReal(name);
  loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    nodes.push(node);
    walk(node.props?.children);
  }
  function render() {
    cursor = 0; refCursor = 0; nodes = [];
    walk(loaded.exports.EnquiryForm({ email: 'practice@example.com', ...props }));
    return nodes;
  }
  render();
  return {
    render, nodes: () => nodes,
    field: name => nodes.find(n => n.props?.name === name),
    change(name, value) { nodes.find(n => n.props?.name === name).props.onChange({ target: { value } }); render(); },
    submit(elements = {}) { return nodes.find(n => n.type === 'form').props.onSubmit({ preventDefault() {}, currentTarget: { elements: { namedItem: key => elements[key] } } }); }
  };
}

test('enquiry retains relevant query prefills but does not offer retired training programmes', () => {
  const form = mount({ initialInterest: 'Research mentoring', initialMessage: 'A dissertation question.' });
  assert.equal(form.field('interest').props.value, 'Research mentoring');
  assert.equal(form.field('message').props.value, 'A dissertation question.');
  assert.equal(mount({ initialInterest: 'Academy' }).field('interest').props.value, 'General enquiry');
  assert.equal(form.nodes().some(n => n.type === 'option' && /Academy|Training/.test(n.props.children)), false);
});

test('blank enquiry text is rejected before any request', async () => {
  const form = mount();
  let validity = '';
  form.change('name', '  ');
  await form.submit({ name: { setCustomValidity: text => { validity = text; }, reportValidity() {} } });
  assert.equal(validity, 'Please enter your name.');
});

test('enquiry prevents duplicate sends, trims the payload and shows success only after saving', async t => {
  let complete, calls = 0, payload;
  t.mock.method(global, 'fetch', async (_url, request) => {
    calls++; payload = JSON.parse(request.body);
    return new Promise(resolve => { complete = resolve; });
  });
  const form = mount();
  form.change('name', ' Test Person '); form.change('email', 'test@example.com'); form.change('message', ' A brief question. ');
  const sending = form.submit();
  await form.submit();
  form.render();
  assert.equal(calls, 1);
  assert.equal(form.nodes().find(n => n.props?.type === 'submit').props.disabled, true);
  assert.equal(form.nodes().some(n => n.props?.className === 'enquiry-success'), false);
  assert.equal(payload.name, 'Test Person'); assert.equal(payload.message, 'A brief question.');
  assert.equal(payload.preferred_time, null);
  complete({ ok: true, json: async () => ({ success: true }) });
  await sending; form.render();
  assert.equal(form.nodes().some(n => n.props?.role === 'status'), true);
  assert.equal(form.field('message'), undefined);
});

test('failed or malformed responses preserve the message and allow a safe retry', async t => {
  for (const response of [
    { ok: false, json: async () => ({ error: 'Online messages are temporarily unavailable.' }) },
    { ok: true, json: async () => { throw new Error('Not JSON'); } }
  ]) {
    t.mock.method(global, 'fetch', async () => response);
    const form = mount();
    form.change('name', 'Test Person'); form.change('email', 'test@example.com'); form.change('message', 'Please keep this message.');
    await form.submit(); form.render();
    assert.equal(form.field('message').props.value, 'Please keep this message.');
    assert.equal(form.nodes().some(n => n.props?.role === 'alert'), true);
    assert.equal(form.nodes().find(n => n.props?.type === 'submit').props.disabled, false);
    t.mock.restoreAll();
  }
});
