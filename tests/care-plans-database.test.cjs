const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const { btree_gist } = require('@electric-sql/pglite/contrib/btree_gist');
const { quoteCarePlan } = require('./helpers/load.cjs')('src/lib/care-plans.ts');
const migration = fs.readFileSync(path.resolve(__dirname,'../supabase/migrations/20261219165514_booking_care_plans.sql'),'utf8');

test('care-plan SQL preserves old bookings, validates prices, retains slot exclusion and exposes no browser RPCs', async () => {
  const pg = new PGlite({ extensions:{btree_gist} });
  try {
    await pg.exec(`create schema auth; create schema storage; create schema extensions; create role anon; create role authenticated; create role service_role bypassrls;
      create table auth.users(id uuid primary key); create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz); create function auth.uid() returns uuid language sql as 'select null::uuid';
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(id uuid primary key,bucket_id text); alter table storage.objects enable row level security;`);
    await pg.exec(fs.readFileSync(path.resolve(__dirname,'../supabase/schema.sql'),'utf8').replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";','').replaceAll('uuid_generate_v4()','gen_random_uuid()'));
    for(const file of ['20261204070238_psychologist_accounts.sql','20261206050038_psychologist_onboarding_calendar.sql','20261207075543_confidential_scheduling.sql']) await pg.exec(fs.readFileSync(path.resolve(__dirname,'../supabase/migrations',file),'utf8'));
    const legacy=randomUUID();
    await pg.query(`insert into booking_requests(id,service_type,format,name,email,consent) values($1,'individual','Online (video)','Legacy synthetic','legacy@example.com',true)`,[legacy]);
    await pg.exec(migration);
    assert.equal((await pg.query('select care_plan from booking_requests where id=$1',[legacy])).rows[0].care_plan,null);
    const psy=randomUUID();
    await pg.query('insert into auth.users values($1)',[psy]);
    await pg.query(`insert into psychologists(id,full_name,email,bio,onboarding_completed_at) values($1,'Synthetic psychologist','psy@example.com','Synthetic test profile',now())`,[psy]);
    await pg.query(`insert into psychologist_availability(psychologist_id,published,notice_hours,windows) values($1,true,1,$2)`,[psy,JSON.stringify(Array.from({length:7},(_,day)=>({day,start:'09:00',end:'18:00'})))]);
    const start=new Date(Date.now()+3*86400000); start.setUTCHours(4,30,0,0);
    const plan=quoteCarePlan('individual',{code:'quarter'});
    const body={id:randomUUID(),psychologist_id:psy,service_type:'individual',format:'Online (video)',preferred_days:['Mon'],preferred_times:['Morning'],name:'Synthetic client',email:'client@example.com',care_plan:plan,client_request_id:randomUUID()};
    await pg.exec('set role service_role');
    assert.equal((await pg.query('select care_plan_booking_ready() as ready')).rows[0].ready,true);
    await pg.query('select reserve_care_plan_booking($1,$2)',[JSON.stringify(body),start.toISOString()]);
    assert.deepEqual((await pg.query('select care_plan from booking_requests where id=$1',[body.id])).rows[0].care_plan,plan);
    await assert.rejects(pg.query('select reserve_care_plan_booking($1,$2)',[JSON.stringify({...body,id:randomUUID(),client_request_id:randomUUID()}),start.toISOString()]),error=>error.code==='23P01');
    for(const patch of [{total:1},{code:null},{months:0},{sessions:1},{currency:'USD'},{k6_score:24}]) {
      const invalid={...body,id:randomUUID(),care_plan:{...plan,...patch}};
      await assert.rejects(pg.query('select reserve_care_plan_booking($1,$2)',[JSON.stringify(invalid),start.toISOString()]));
    }
    assert.equal((await pg.query('select count(*)::integer as count from booking_requests')).rows[0].count,2);
    await pg.exec('reset role');
    await pg.exec(migration);
    assert.equal((await pg.query('select count(*)::integer as count from booking_requests')).rows[0].count,2);
    for(const role of ['anon','authenticated']) {
      await pg.exec(`set role ${role}`);
      await assert.rejects(pg.query('select * from booking_requests'));
      await assert.rejects(pg.query('select care_plan_booking_ready()'));
      await assert.rejects(pg.query('select reserve_care_plan_booking($1,$2)',[JSON.stringify(body),start.toISOString()]));
      await pg.exec('reset role');
    }
  } finally { await pg.close(); }
});
