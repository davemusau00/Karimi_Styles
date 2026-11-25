import test from 'node:test';
import assert from 'node:assert/strict';
import server from './index.js';
import { relativeDay } from '../frontend/data.js';
import { localDatabase, localBucket } from '../scripts/local-data.mjs';

function setup(t) {
  const DB = localDatabase();
  t.after(() => DB.close());
  const env = {DB,BUCKET:localBucket(),STUDIO_OWNER_EMAIL:'owner@atelier.test'};
  const signIn = {'oai-authenticated-user-id':'owner-id','oai-authenticated-user-email':'owner@atelier.test'};
  const http = (path,{data,token,studio,headers,method,body} = {}) => {
    const options = {headers:{...headers,...(studio ? signIn : {}),...(token ? {'X-Client-Key':token} : {})}};
    if (data !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(data);
    }
    if (body) options.body = body;
    options.method = method || (options.body ? 'POST' : 'GET');
    return server.fetch(new Request('https://atelier.example'+path,options),env);
  };
  const endpoint = (id,action) => '/api/studio/enquiries/' + id + '/' + action;
  const intake = (kind = 'commission') => ({
    requestId:crypto.randomUUID(),name:'Test client',contact:'fictional@example.com',
    title:'A custom look',note:'Make a test piece.',date:relativeDay(4),kind,
  });
  async function create(kind) {
    return (await ok(await http('/api/enquiries',{data:intake(kind)}),201));
  }
  async function quote(enquiry, data = {total:'8500.50',deposit:'4000.25',note:'Custom garment',version:0}) {
    return http(endpoint(enquiry.id,'quote'),{studio:true,data});
  }
  const accept = (enquiry,version) => http('/api/client/accept',{token:enquiry.clientKey,data:{version}});
  const confirm = (enquiry,reference,version=1) => http(endpoint(enquiry.id,'confirm'),{studio:true,data:{version,method:'mpesa',reference}});
  async function confirmed(kind,reference) {
    const enquiry = await create(kind);
    await ok(await quote(enquiry));
    await ok(await accept(enquiry,1));
    await ok(await confirm(enquiry,reference));
    return enquiry;
  }
  return {http, endpoint, intake, create, quote, accept, confirm, confirmed, DB};
}

async function ok(response,status=200) {
  const result = await response.json();
  assert.equal(response.status,status,JSON.stringify(result));
  return result;
}

test('persistent intake is idempotent, studio is restricted, and a client link is scoped',async (t) => {
  const {http,intake,DB} = setup(t);
  const data = intake();
  const first = await ok(await http('/api/enquiries',{data}),201);
  const retry = await ok(await http('/api/enquiries',{data}),201);
  assert.deepEqual(retry, first);
  assert.equal(DB.prepare('SELECT count(*) AS count FROM enquiries').first().count,1);
  assert.equal((await http('/api/studio')).status,403);
  assert.equal((await http('/api/studio',{headers:{
    'oai-authenticated-user-id':'another','oai-authenticated-user-email':'another@atelier.test',
  }})).status,403);
  assert.equal((await http('/api/client',{token:'f'.repeat(48)})).status,404);
  const owner = await ok(await http('/api/studio',{studio:true}));
  assert.equal(owner.enquiries[0].contact,data.contact);
  const client = await ok(await http('/api/client',{token:first.clientKey}));
  assert.equal(client.record.title,data.title);
  assert.equal(client.record.contact,undefined);
  assert.equal(client.record.clientKey,undefined);
  assert.equal((await http('/api/enquiries',{data,headers:{Origin:'https://elsewhere.test'}})).status,403);
});

test('quote revisions, deposits and balances retain correct state after a duplicate payment',async (t) => {
  const {http,create,quote,accept,confirm,endpoint,DB} = setup(t);
  const first = await create();
  await ok(await quote(first));
  await ok(await quote(first,{total:'8750.50',deposit:'4250.25',note:'Updated custom garment',version:1}));
  assert.equal((await accept(first,1)).status,409);
  await ok(await accept(first,2));
  await ok(await confirm(first,'test-reference',2));
  await ok(await confirm(first,'test-reference',2));
  assert.equal(DB.prepare('SELECT count(*) AS count FROM projects').first().count,1);
  assert.equal(DB.prepare('SELECT count(*) AS count FROM quote_revisions').first().count,2);
  assert.equal(DB.prepare('SELECT amount FROM payments').first().amount,425025);
  const second = await create();
  await ok(await quote(second));
  await ok(await accept(second,1));
  assert.equal((await confirm(second,'TEST-REFERENCE')).status,409);
  assert.equal(DB.prepare('SELECT stage FROM enquiries WHERE id=?').bind(second.id).first().stage,'accepted');
  assert.equal(DB.prepare('SELECT count(*) AS count FROM projects').first().count,1);
  await ok(await http(endpoint(first.id,'balance'),{studio:true,data:{method:'cash',reference:'balance-reference'}}));
  assert.equal(DB.prepare("SELECT amount FROM payments WHERE kind='balance'").first().amount,450025);
  const client = await ok(await http('/api/client',{token:first.clientKey}));
  assert.equal(client.record.balance.ref,undefined);
  assert.ok(client.record.balance.date);
});

test('calendar rejects overlaps, distinguishes fitting and studio appointments, and releases cancelled slots',async (t) => {
  const {http,confirmed,endpoint} = setup(t);
  const fitting = await confirmed('commission','fitting-test');
  const event = await confirmed('events','event-test');
  const day = relativeDay(1);
  assert.equal((await http('/api/client/booking',{token:event.clientKey,data:{day,time:'10:00',duration:120}})).status,409);
  await ok(await http('/api/client/booking',{token:fitting.clientKey,data:{day,time:'10:30',duration:30}}));
  assert.equal((await http(endpoint(event.id,'booking'),{studio:true,data:{day,time:'10:00',duration:120}})).status,409);
  await ok(await http(endpoint(event.id,'booking'),{studio:true,data:{day,time:'11:00',duration:120}}));
  const busy = await ok(await http('/api/client/availability?day='+day+'&duration=30',{token:fitting.clientKey}));
  assert.deepEqual(busy.busy,['11:00','11:30']);
  await ok(await http(endpoint(event.id,'booking'),{studio:true,data:{status:'cancelled'}}));
  await ok(await http('/api/client/booking',{token:fitting.clientKey,data:{day,time:'11:30',duration:30}}));
  const client = await ok(await http('/api/client',{token:fitting.clientKey}));
  assert.equal(client.booking.time,'11:30');
});

test('publishing exposes approved content and uploaded images without publishing drafts',async (t) => {
  const {http} = setup(t);
  const fields = {first:'Made with',second:'love.',intro:'Custom work and small collections.',
    paymentInstructions:'Studio payment instructions',revision:0};
  await ok(await http('/api/studio/website',{studio:true,data:fields}));
  assert.equal((await http('/api/studio/website',{studio:true,data:fields})).status,409);
  const before = await ok(await http('/api/content'));
  assert.equal(before.website.heroFirst,'Made with');
  assert.equal(before.website.paymentInstructions,undefined);
  assert.equal(before.looks.some((look) => look.id==='scarlet'),false);
  const jpeg = new Uint8Array([255,216,255,224,8,255,217]);
  const {image} = await ok(await http('/api/studio/media',{studio:true,body:jpeg}),201);
  assert.equal((await http('/media/'+image)).status,404);
  assert.equal((await http('/media/'+image,{studio:true})).status,200);
  const draft = {title:'Test look',description:'Editorial sample used by the test.',alt:'Red crochet',
    image,kind:'archive',status:'draft',revision:0};
  const {id} = await ok(await http('/api/studio/looks',{studio:true,data:draft}));
  assert.equal((await http('/media/'+image)).status,404);
  await ok(await http('/api/studio/looks/'+id,{studio:true,data:{...draft,status:'published',revision:1}}));
  assert.equal((await http('/media/'+image)).headers.get('Content-Type'),'image/jpeg');
  const after = await ok(await http('/api/content'));
  assert.ok(after.looks.some((look) => look.id===id));
});

test('project steps persist independently of navigation',async (t) => {
  const {http} = setup(t);
  const {id} = await ok(await http('/api/studio/projects',{studio:true,data:{title:'Collection shoot',date:relativeDay(2),task:'Choose the looks'}}),201);
  const path = '/api/studio/projects/' + id + '/steps';
  await ok(await http(path,{studio:true,data:{title:'Book the venue'}}));
  await ok(await http(path,{studio:true,data:{index:0,done:true}}));
  const state = await ok(await http('/api/studio',{studio:true}));
  assert.deepEqual(state.projects[0].tasks,[{title:'Choose the looks',done:true},{title:'Book the venue',done:false}]);
});
