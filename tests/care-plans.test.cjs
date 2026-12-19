const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load.cjs');
const { quoteCarePlan, CarePlanError } = load('src/lib/care-plans.ts');
const { validateBooking } = load('src/lib/booking-validation.ts');
const { scoreK6, validateImpactDays } = load('src/lib/k6.ts');
const valid = { service_type: 'individual', format: 'Online (video)', preferred_days: ['Mon'], preferred_times: ['Morning'], name: 'Synthetic client', email: 'synthetic@example.com', consent: true };

test('care-plan quotes retain approved totals, service rates and custom duration/frequency', () => {
  for (const [code, sessions, total] of [['month',4,5600],['quarter',12,15600],['halfyear',24,28800]]) {
    const plan = quoteCarePlan('individual', {code});
    assert.equal(plan.sessions,sessions); assert.equal(plan.total,total); assert.equal(plan.provisional,true);
    assert.equal(quoteCarePlan('couples',{code}).total,total*2);
  }
  assert.equal(quoteCarePlan('fertility',{code:'month'}).total,7400);
  assert.equal(quoteCarePlan('individual',{code:'custom',months:12,sessions_per_month:8}).total,115200);
  assert.equal(quoteCarePlan('individual',{code:'custom',months:1,sessions_per_month:1}).total,1400);
  assert.equal(quoteCarePlan('assessment',{code:'single'}),null);
});

test('care plans reject forged prices, altered presets, ineligible services and malformed numbers', () => {
  for (const input of [{code:'month',total:1},{code:'month',months:6},{code:'custom',months:0,sessions_per_month:4},{code:'custom',months:1,sessions_per_month:9},{code:'custom',months:'3',sessions_per_month:4},{code:'custom',months:3.5,sessions_per_month:4},{code:'custom',months:3,sessions_per_month:NaN},[],{},'month']) assert.throws(()=>quoteCarePlan('individual',input),CarePlanError);
  for(const service of ['assessment','unsure','unknown','toString']) assert.throws(()=>quoteCarePlan(service,{code:'month'}),CarePlanError);
  const saved=validateBooking({...valid,care_plan:{code:'quarter'},k6_answers:[4,4,4,4,4,4],k6_score:24},'2026-01-01');
  assert.equal(saved.care_plan.total,15600); assert.equal(saved.k6_answers,undefined); assert.equal(saved.k6_score,undefined);
  assert.equal(validateBooking(valid,'2026-01-01').care_plan,undefined);
});

test('K6 scores all 15,625 complete response combinations with the correct direction and boundary', () => {
  for(let number=0;number<15625;number++) {
    let value=number; const answers=[];
    for(let i=0;i<6;i++){answers.push(value%5); value=Math.floor(value/5);}
    const result=scoreK6(answers), expected=answers.reduce((sum,n)=>sum+n,0);
    assert.equal(result.score,expected); assert.equal(result.elevated,expected>=13);
  }
  assert.equal(scoreK6([0,0,0,0,0,0]).score,0);
  assert.equal(scoreK6([4,4,4,4,4,4]).score,24);
  for(const values of [null,[],[0,0,0,0,0],[0,0,0,0,0,null],[0,0,0,0,0,'4'],[0,0,0,0,0,NaN],[0,0,0,0,0,5]]) assert.throws(()=>scoreK6(values));
  assert.equal(validateImpactDays('12','18'),null);
  assert.match(validateImpactDays('12','19'),/exceed 30/);
  for(const pair of [['-1',''],['1.2','0'],['31','0']]) assert.match(validateImpactDays(...pair),/whole number/);
});

test('bundle API fails safely before SQL setup; canonical plans save through both booking paths without K6 data', async () => {
  const previous={url:process.env.NEXT_PUBLIC_SUPABASE_URL,key:process.env.SUPABASE_SERVICE_ROLE_KEY};
  process.env.NEXT_PUBLIC_SUPABASE_URL='https://synthetic.supabase.co'; process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic';
  let ready=false,writes=0,captured,usedRpc,existing=false;
  const id='12345678-1234-1234-1234-123456789012';
  const slot='2030-01-14T04:30:00.000Z';
  const db={from(){let operation='select'; const q={select(){return q},eq(){return q},is(){return q},update(){operation='update';return q},insert(value){writes++;captured=value;return q},async maybeSingle(){return {data:operation==='update'||existing?{id}:null,error:null}},async single(){return {data:{id:captured.id},error:null}},then(resolve){resolve({error:null})}};return q;}, async rpc(name,args){usedRpc=name;writes++;captured=args.p_booking;return {data:captured.id,error:null}}};
  const {POST}=load('src/app/api/booking/route.ts',{
    '@/lib/supabase/service':{createServiceClient:()=>db}, '@/lib/care-plan-setup':{carePlansReady:async()=>ready},
    '@/lib/privacy-audit':{rateLimit:async()=>{},PrivacyAccessError:class extends Error{}},
    '@/lib/client-privacy':{encryptClientData:()=> 'synthetic-ciphertext',PRIVATE_HEADERS:{'Cache-Control':'no-store'}},
    '@/lib/psychologists':{assignedPsychologist:async()=>({is_active:true,onboarding_completed_at:'2026-01-01',email:'staff@example.com'}),PeopleError:class extends Error{}},
    '@/lib/availability':{availableSlots:async()=>[slot]}, '@/lib/booking-mail':{sendTherapistBookingNotification:async()=>({status:'unavailable'})},
    '@/lib/booking-status':{bookingStatusUrl:()=>'/private-status'}
  });
  const send=body=>POST(new Request('https://manoyuti.example/api/booking',{method:'POST',headers:{origin:'https://manoyuti.example'},body:JSON.stringify(body)}));
  try {
    const body={...valid,care_plan:{code:'month'},client_request_id:id,k6_answers:[4,4,4,4,4,4]};
    assert.equal((await send(body)).status,503); assert.equal(writes,0);
    ready=true;
    assert.equal((await send(body)).status,200); assert.equal(captured.care_plan.total,5600); assert.equal(captured.k6_answers,undefined);
    assert.equal((await send({...body,psychologist_id:id,slot})).status,200); assert.equal(usedRpc,'reserve_care_plan_booking');
    assert.equal(captured.care_plan.sessions,4);
    const before=writes; existing=true;
    assert.equal((await send(body)).status,200); assert.equal(writes,before);
  } finally {
    if(previous.url===undefined)delete process.env.NEXT_PUBLIC_SUPABASE_URL;else process.env.NEXT_PUBLIC_SUPABASE_URL=previous.url;
    if(previous.key===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=previous.key;
  }
});
