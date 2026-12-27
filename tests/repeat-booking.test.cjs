const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const load = require("./helpers/load.cjs");

test("return booking data and linked submissions require the exact verified source booking", async () => {
  const source = randomUUID(), unrelated = randomUUID();
  const original = { name: "Synthetic", email: "client@example.com", phone: null,
    service_type: "couples", format: "Online (video)", psychologist_id: randomUUID() };
  let reads = 0;
  const db = { from(table) {
    reads++;
    const chain = {
      select(columns) {
        assert.doesNotMatch(columns, /note|location|calendar_consent/);
        return chain;
      },
      eq(){return chain;}, not(){return chain;},
      maybeSingle: async () => ({data: table === "psychologists" ? {full_name:"Test therapist"} : original}),
    };
    return chain;
  }};
  const mocks = {
    "@/lib/client-access": { verifiedClientBooking: async id => id === source },
    "@/lib/supabase/service": {createServiceClient: () => db},
    "@/lib/privacy-audit": {auditAccess: async () => {}, rateLimit:async()=>{}, PrivacyAccessError:class extends Error{}},
    "@/lib/booking-progress": {bookingProgress:async()=>({remaining:2,active:true,plan:{unit_price:2600}})},
  };
  const {GET} = load("src/app/api/booking/[id]/repeat/route.ts",mocks);
  const request = id => GET(new Request("http://localhost"), {params: Promise.resolve({id})});
  assert.equal((await request(unrelated)).status,403);
  assert.equal(reads,0);
  const allowed = await request(source);
  assert.match(allowed.headers.get("cache-control"),/no-store/);
  assert.deepEqual(await allowed.json(),{...original,psychologist_name:"Test therapist",
    bundle:{remaining:2,unit_price:2600,available:true}});
  const {POST} = load("src/app/api/booking/route.ts", {
    ...mocks,
    "@/lib/booking-mail":{},
    "@/lib/care-plan-setup":{},
    "@/lib/availability":{},
  });
  const post = extra => POST(new Request("https://manoyuti.example/api/booking",{
    method:"POST",headers:{"content-type":"application/json",origin:"https://manoyuti.example"},
    body:JSON.stringify({...original,preferred_days:["Mon"],preferred_times:["Morning"],consent:true,...extra})
  }));
  assert.equal((await post({repeat_of:unrelated,bundle_visit:true})).status,403);
  assert.equal((await post({bundle_visit:true})).status,400);
  assert.equal(reads,2);
});
