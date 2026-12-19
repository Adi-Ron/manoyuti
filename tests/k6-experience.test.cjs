const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load.cjs');

function mount(t) {
  let states=[],cursor=0,nodes=[],effects=[],listeners=new Map();
  const win=global.window;
  global.window={addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:()=>{},scrollTo:()=>{}};
  t.after(()=>{if(win===undefined)delete global.window;else global.window=win;});
  t.mock.method(global,'fetch',()=>{throw new Error('The check-in must not send answers anywhere.');});
  const Component=load('src/app/(public)/wellbeing-check/K6CheckIn.tsx',{
    react:{useState(initial){const i=cursor++;if(!(i in states))states[i]=initial;return[states[i],next=>{states[i]=typeof next==='function'?next(states[i]):next;}];},useEffect:fn=>effects.push(fn),useRef:()=>({current:null})},
    'next/link':{__esModule:true,default:'a'}
  }).K6CheckIn;
  function walk(node){if(!node||typeof node!=='object')return;if(Array.isArray(node))return node.forEach(walk);nodes.push(node);walk(node.props?.children);}
  function render(){cursor=0;nodes=[];effects=[];walk(Component());}
  const text=node=>!node?'':typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(text).join(''):text(node.props?.children);
  render(); effects[0]();
  return {render, text:()=>nodes.map(text).join(' '),click(label){const button=nodes.find(n=>n.type==='button'&&text(n).includes(label));assert.ok(button,label);button.props.onClick();render();},answer(value){const input=nodes.find(n=>n.type==='input'&&n.props.type==='radio'&&Number(n.props.value)===value);input.props.onChange();render();},submit(){nodes.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});render();},hide(){listeners.get('pagehide')();render();},states:()=>states};
}

test('K6 is optional, requires every answer, shows a zero score and clears results on leaving without network calls', t => {
  const form=mount(t);
  form.click('Start my check-in');form.submit();
  assert.match(form.text(),/Choose the answer/);
  for(let i=0;i<6;i++){form.answer(0);form.submit();}
  assert.equal(form.states()[0],'result');
  assert.match(form.text(),/below the commonly used/);
  form.hide();
  assert.equal(form.states()[0],'intro');
  assert.deepEqual(form.states()[2],[null,null,null,null,null,null]);
});

test('K6 permits review and changed answers, gives careful higher-distress guidance and fully resets', t => {
  const form=mount(t); form.click('Start my check-in');
  for(let i=0;i<6;i++){form.answer(4);form.submit();}
  assert.match(form.text(),/higher level of psychological distress/);
  form.click('Review answers');form.answer(0);form.submit();
  assert.equal(form.states()[2][0],0);
  for(let i=1;i<6;i++)form.submit();
  assert.equal(form.states()[0],'result');
  form.click('Clear answers');
  assert.equal(form.states()[0],'intro');
  assert.deepEqual(form.states()[2],[null,null,null,null,null,null]);
});
