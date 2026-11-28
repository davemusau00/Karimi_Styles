import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import server from './index.js';
import { relativeDay, today } from '../frontend/data.js';
import { localDatabase, localBucket } from '../scripts/local-data.mjs';

function setup(t,DB = localDatabase()) {
  t.after(() => DB.close());
  const env = {DB,BUCKET:localBucket(),STUDIO_OWNER_EMAIL:'owner@atelier.test',CLIENT_LINK_SECRET:'7'.repeat(64)};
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

test('production migrates legacy records once and leaves standalone projects alone', async (t) => {
  const directory = mkdtempSync(join(tmpdir(),'karimi-upgrade-'));
  const path = join(directory,'atelier.sqlite');
  const old = new DatabaseSync(path);
  old.exec(readFileSync(new URL('../drizzle/0000_atelier.sql',import.meta.url),'utf8'));
  const id = 'KAR-1111111111111111';
  const projectId = 'P-1111111111111111';
  const token = 'a'.repeat(48);
  const created = new Date().toISOString();
  const target = relativeDay(5);
  old.prepare(`INSERT INTO enquiries(id,request_id,client_key,kind,name,contact,title,note,target_day,stage,
    quote_version,total,deposit,quote_note,created,updated)
    VALUES (?,?,?,'commission','Fictional','fake@example.com','Legacy commission','Keep my brief',?,'confirmed',
    1,100000,30000,'Keep my quote',?,?)`).run(id,crypto.randomUUID(),token,target,created,created);
  old.prepare('INSERT INTO projects(id,enquiry_id,title,target_day,tasks,created) VALUES (?,?,?,?,?,?)')
    .run(projectId,id,'Legacy commission',target,'[{"title":"Legacy step","done":true}]',created);
  old.prepare(`INSERT INTO payments VALUES ('PAY-legacy',?,'deposit',30000,'legacy-reference','cash','owner-id',?)`).run(id,created);
  old.prepare(`INSERT INTO bookings VALUES ('F-legacy',?,?,600,30,'booked',?)`).run(id,relativeDay(2),created);
  old.close();

  let db = localDatabase(path);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM commission_production').first().count,1);
  db.close();
  db = localDatabase(path);
  const {http} = setup(t,db);
  t.after(() => rmSync(directory,{recursive:true,force:true}));
  const existing = await ok(await http('/api/v2/studio/projects/'+projectId+'/production',{studio:true}));
  assert.equal(existing.brief,'Keep my brief');
  assert.equal(existing.finances.balanceMinor,70000);
  assert.equal(existing.dueDay,target);
  assert.equal(existing.booking.id,'F-legacy');
  assert.equal((await ok(await http('/api/client',{token}))).record.quote.note,'Keep my quote');
  assert.equal(db.prepare('SELECT client_key FROM enquiries WHERE id=?').bind(id).first().client_key,'retired:'+id);
  const migrated = db.prepare('SELECT source,token_digest FROM enquiry_client_links WHERE enquiry_id=?').bind(id).first();
  assert.equal(migrated.source,'legacy');
  assert.equal(migrated.token_digest.length,64);
  assert.notEqual(migrated.token_digest,token);
  const studio = await ok(await http('/api/studio',{studio:true}));
  assert.deepEqual(studio.projects[0].tasks,[{title:'Legacy step',done:true}]);
  assert.equal(studio.productionToday.length,1);
  const {id:standalone} = await ok(await http('/api/studio/projects',{studio:true,data:{title:'Editorial',task:'Shoot the collection'}}),201);
  assert.equal((await http('/api/v2/studio/projects/'+standalone+'/production',{studio:true})).status,404);
});

test('quote deadlines and enquiry follow-ups preserve version history and private scope',async (t) => {
  const {http,create,quote,accept,DB,endpoint} = setup(t);
  const enquiry = await create();
  const another = await create();
  const deadline = relativeDay(6);
  const fields = {total:'3100.05',deposit:'0',note:'Agreed bespoke work',validUntil:deadline,version:0};
  await ok(await quote(enquiry,fields));
  const documentPath = '/api/v2/client/enquiry/quotes/1';
  assert.equal((await http(documentPath)).status,404);
  assert.equal((await http(documentPath,{token:another.clientKey})).status,404);
  const document = await http(documentPath,{token:enquiry.clientKey});
  assert.equal(document.status,200);
  assert.equal(document.headers.get('cache-control'),'private, no-store');
  assert.match(document.headers.get('content-disposition'),/attachment.*-v1\.txt/);
  assert.match(await document.text(),/Total: KSh 3100\.05/);

  const path = '/api/v2/studio/enquiries/'+enquiry.id+'/follow-up';
  const followup = {source:'instagram',nextAction:'Call after rehearsal',dueDay:today(),outcomeReason:'Internal notes',revision:1};
  assert.equal((await http(path,{method:'PUT',data:followup,token:enquiry.clientKey})).status,403);
  const saved = await ok(await http(path,{method:'PUT',data:followup,studio:true}));
  assert.equal(saved.revision,2);
  assert.equal((await http(path,{method:'PUT',data:followup,studio:true})).status,409);

  const expired = '2020-01-01T21:00:00.000Z';
  DB.prepare('UPDATE enquiries SET quote_expires_at=? WHERE id=?').bind(expired,enquiry.id).run();
  const expiredResponse = await http('/api/client',{token:enquiry.clientKey});
  const client = await ok(expiredResponse);
  assert.equal(client.record.quote.expired,true);
  assert.doesNotMatch(JSON.stringify(client),/Internal notes|Call after rehearsal|instagram|token_digest/);
  assert.equal((await accept(enquiry,1)).status,409);
  const ask = () => http('/api/client/request-quote',{token:enquiry.clientKey,data:{version:1}});
  await ok(await ask());
  await ok(await ask());
  const studio = (await ok(await http('/api/studio',{studio:true}))).enquiries.find(({id}) => id===enquiry.id);
  assert.equal(studio.quote.updateRequested,true);
  assert.equal(studio.followup.revision,3);
  await ok(await http(endpoint(enquiry.id,'quote'),{studio:true,data:{...fields,total:'3200.05',version:1}}));
  assert.equal((await accept(enquiry,1)).status,409);
  assert.equal((await http(documentPath,{token:enquiry.clientKey})).status,404);
  await ok(await accept(enquiry,2));
  await ok(await accept(enquiry,2));
  assert.deepEqual(DB.prepare('SELECT version,total,expires_at FROM quote_revisions WHERE enquiry_id=? ORDER BY version')
    .bind(enquiry.id).all().results.map(({version,total,expires_at}) => [version,total,expires_at]),
  [[1,310005,deadline+'T21:00:00.000Z'],[2,320005,deadline+'T21:00:00.000Z']]);
});

test('replacing and revoking links blocks every old client route and persists only digests',async (t) => {
  const {http,create,intake,DB,quote} = setup(t);
  const data = intake();
  const original = await ok(await http('/api/enquiries',{data}),201);
  const other = await create();
  await ok(await quote(original));
  const root = '/api/v2/studio/enquiries/'+original.id+'/client-links';
  const payload = {currentLinkId:original.linkId,validUntil:relativeDay(20),commandId:crypto.randomUUID()};
  const replace = (body,studio=true) => http(root,{data:body,studio});
  assert.equal((await replace(payload,false)).status,403);
  const [first,second] = await Promise.all([replace(payload),replace(payload)]);
  const replacement = await ok(first,201);
  assert.deepEqual(await ok(second,201),replacement);
  assert.notEqual(replacement.clientKey,original.clientKey);
  assert.equal((await replace({...payload,commandId:crypto.randomUUID()})).status,409);
  assert.equal((await replace({...payload,validUntil:relativeDay(21)})).status,409);
  assert.equal((await http('/api/client',{token:replacement.clientKey})).status,200);
  for (const [path,data] of [['/api/client'],['/api/client/accept',{version:1}],
    ['/api/client/booking',{day:relativeDay(3),time:'10:00',duration:30}],
    ['/api/v2/client/change-orders'],['/api/v2/client/enquiry/quotes/1']]) {
    assert.equal((await http(path,{token:original.clientKey,data})).status,404,path);
  }
  assert.equal((await ok(await http('/api/enquiries',{data}),201)).clientKey,null);
  const studioResponse = await ok(await http('/api/studio',{studio:true}));
  assert.doesNotMatch(JSON.stringify(studioResponse),new RegExp(replacement.clientKey+'|'+original.clientKey));
  assert.equal(DB.prepare('SELECT COUNT(*) AS count FROM enquiry_client_links WHERE enquiry_id=?').bind(original.id).first().count,2);
  const wrong = '/api/v2/studio/enquiries/'+other.id+'/client-links/'+replacement.id+'/revoke';
  assert.equal((await http(wrong,{data:{},studio:true})).status,404);
  await ok(await http(root+'/'+replacement.id+'/revoke',{studio:true,data:{}}));
  await ok(await http(root+'/'+replacement.id+'/revoke',{studio:true,data:{}}));
  assert.equal((await replace(payload)).status,409);
  assert.equal((await http('/api/client',{token:replacement.clientKey})).status,404);
  assert.equal((await http('/api/client',{token:other.clientKey})).status,200);
  assert.equal(DB.prepare('SELECT COUNT(*) AS count FROM enquiries WHERE length(client_key)=48').first().count,0);
});

test('discovery publishes canonical pages and sitemap entries only for published looks',async (t) => {
  const {http} = setup(t);
  const publicOrigin = 'https://atelier.example';
  const sitemap = async () => {
    const response = await http('/sitemap.xml');
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/^application\/xml/);
    return response.text();
  };
  const initial = await sitemap();
  assert.ok(initial.includes('<loc>'+publicOrigin+'/collections/atelier</loc>'));
  assert.ok(initial.includes('<loc>'+publicOrigin+'/looks/yellow</loc>'));
  assert.doesNotMatch(initial,/scarlet|\/client|\/studio|\/api/);
  assert.equal((await http('/looks/scarlet',{studio:true})).status,404);
  assert.equal((await http('/looks/YELLOW/')).headers.get('location'),'/looks/yellow');
  const page = await http('/looks/yellow');
  assert.equal(page.status,200);
  const html = await page.text();
  assert.ok(html.includes('<link rel="canonical" href="'+publicOrigin+'/looks/yellow">'));
  assert.ok(html.includes(publicOrigin+'/assets/yellow.webp'));
  assert.ok(html.includes('/#home/look/yellow'));
  assert.equal((await http('/looks/yellow',{method:'HEAD'})).body,null);

  const edited = {title:'Yellow <Edit>',description:'A stitch & colour study',alt:'Yellow crochet',
    kind:'commission',status:'published',image:'yellow',revision:0};
  await ok(await http('/api/studio/looks/yellow',{studio:true,data:edited}));
  const renamed = await (await http('/looks/yellow')).text();
  assert.match(renamed,/Yellow &lt;Edit&gt;/);
  assert.doesNotMatch(renamed,/Yellow <Edit>/);
  assert.match(await (await http('/collections/atelier')).text(),/href="\/looks\/yellow"/);
  const {id} = await ok(await http('/api/studio/looks',{studio:true,data:{...edited,status:'draft',title:'Secret draft'}}));
  assert.equal((await http('/looks/'+id.toLowerCase(),{studio:true})).status,404);
  assert.doesNotMatch(await sitemap(),new RegExp(id,'i'));
  await ok(await http('/api/studio/looks/yellow',{studio:true,data:{...edited,status:'draft',revision:1}}));
  assert.equal((await http('/looks/yellow')).status,404);
  assert.doesNotMatch(await sitemap(),/\/looks\/yellow/);
  assert.equal((await http('/api/studio')).headers.get('x-robots-tag'),'noindex');
  assert.match(await (await http('/robots.txt')).text(),/Sitemap: https:\/\/atelier\.example\/sitemap\.xml/);
});

test('production reaches paid handover with private history, scoped approvals and atomic retries', async (t) => {
  const {http,confirmed,DB,endpoint} = setup(t);
  const commission = await confirmed('commission','production-deposit');
  const other = await confirmed('commission','another-deposit');
  const projects = await ok(await http('/api/studio',{studio:true}));
  const project = projects.projects.find((row) => row.enquiry===commission.id);
  const base = '/api/v2/studio/projects/'+project.id+'/';
  const readDetail = async () => ok(await http(base+'production',{studio:true}));
  const request = (path,data,method) => http(path,{studio:true,data,method});
  const dataFor = async (fields) => ({commandId:crypto.randomUUID(),revision:(await readDetail()).revision,...fields});
  const write = async (action,fields,status=200) => ok(await request(base+action,await dataFor(fields),action==='production' ? 'PATCH' : 'POST'),status);
  const ago = today();
  const stage = (status,fields={}) => write('production',{status,nextAction:'Finish lining',actionDay:relativeDay(2),agreedDay:relativeDay(5),...fields});

  assert.equal((await http(base+'production')).status,403);
  assert.equal((await http(base+'measurements',{token:commission.clientKey,data:{}})).status,403);
  await write('handover',{day:ago,method:'pickup'},409);
  await stage('making');
  const measure = await dataFor({unit:'cm',values:{bust:88.5,waist:68}});
  const duplicates = await Promise.all([request(base+'measurements',measure),request(base+'measurements',measure)]);
  assert.deepEqual(await ok(duplicates[0]),await ok(duplicates[1]));
  assert.equal((await request(base+'measurements',{...measure,values:{waist:65}})).status,409);
  await write('measurements',{unit:'in',values:{bust:35,waist:27}});
  const measurements = (await readDetail()).measurements;
  assert.deepEqual(measurements.map(({version,unit,recordedBy}) => [version,unit,recordedBy]),[[2,'in','owner-id'],[1,'cm','owner-id']]);
  await write('measurements',{unit:'in',values:{waist:500}},400);
  await stage('fitting');
  await http('/api/client/booking',{token:commission.clientKey,data:{day:relativeDay(1),time:'10:00',duration:30}}).then((r) => ok(r));
  const bookingId = (await readDetail()).booking.id;
  const fitting = await write('fitting-notes',{day:ago,bookingId,issue:'Private fitting issue',alteration:'Adjust hem',decision:'open'});
  await write('production',{status:'finishing',agreedDay:relativeDay(5)},409);
  await write('fitting-notes',{day:ago,bookingId,supersedes:fitting.id,issue:'Private corrected note',alteration:'Adjust hem',decision:'agreed'});
  assert.equal((await readDetail()).fittings.at(-1).superseded,1);
  await stage('finishing');

  const cost = await dataFor({category:'material',basis:'actual',amount:'150.50',description:'Private material entry'});
  assert.deepEqual(await ok(await request(base+'costs',cost)),await ok(await request(base+'costs',cost)));
  await write('costs',{category:'labour',basis:'actual',amount:'300',description:'Sewing'});
  await write('costs',{category:'delivery',basis:'estimate',amount:'55',description:'Delivery estimate'});

  const offer = await write('change-orders',{scope:'Shorter hem, updated schedule',total:'3500.25',day:relativeDay(6)});
  const approve = '/api/v2/client/change-orders/'+offer.id+'/accept';
  const decision = await dataFor({});
  assert.equal((await http(approve,{token:other.clientKey,data:decision})).status,404);
  assert.equal((await http(approve,{token:commission.clientKey,data:{...decision,revision:decision.revision-1}})).status,409);
  assert.equal((await http(approve,{token:commission.clientKey,data:decision,headers:{Origin:'https://elsewhere.test'}})).status,403);
  await write('quality-checks',{result:'pass'},409);
  const approvals = await Promise.all([http(approve,{token:commission.clientKey,data:decision}),http(approve,{token:commission.clientKey,data:decision})]);
  assert.deepEqual(await ok(approvals[0]),await ok(approvals[1]));
  const client = await ok(await http('/api/client',{token:commission.clientKey}));
  assert.equal(client.production.changes[0].currentTotalMinor,850050);
  assert.equal(client.production.totalMinor,350025);
  assert.equal(client.production.balanceMinor,-50000);
  assert.equal(client.record.quote.total,8500.5);
  assert.doesNotMatch(JSON.stringify(client),/Private fitting issue|Private material entry|measurements|costs|recordedBy/);
  assert.equal((await request(endpoint(commission.id,'balance'),{method:'cash',reference:'legacy-after-change'})).status,409);
  await write('settlements',{kind:'refund',amount:'500.01',method:'mpesa',reference:'credit-excess'},409);
  await write('settlements',{kind:'refund',amount:'500',method:'cash',reference:'PRODUCTION-DEPOSIT'},409);
  assert.equal(DB.prepare('SELECT COUNT(*) AS count FROM commission_settlements').first().count,0);

  const ready = await dataFor({status:'ready',agreedDay:relativeDay(6)});
  await ok(await request(base+'production',ready,'PATCH'),409);
  await write('quality-checks',{result:'rework',notes:'Secure inside seam'});
  await write('quality-checks',{result:'pass'});
  await write('production',{status:'ready',agreedDay:relativeDay(6)});
  await write('handover',{day:ago,method:'delivery'},409);
  await write('settlements',{kind:'refund',amount:'500',method:'mpesa',reference:'refund-verified'});
  const handover = await dataFor({day:ago,method:'delivery',reference:'Fictional tracking'});
  const completed = await ok(await request(base+'handover',handover));
  assert.deepEqual(await ok(await request(base+'handover',handover)),completed);
  const final = await readDetail();
  assert.equal(final.status,'delivered');
  assert.equal(final.finances.contributionMinor,304975);
  assert.equal(final.finances.balanceMinor,0);
  assert.equal(final.handover.handed_over_by,'owner-id');
  assert.equal(final.booking,null);
  assert.equal(final.releasedBooking.id,bookingId);
  assert.equal(DB.prepare('SELECT status FROM bookings WHERE id=?').bind(bookingId).first().status,'cancelled');
  await ok(await http('/api/client/booking',{token:other.clientKey,data:{day:relativeDay(1),time:'10:00',duration:30}}));
  assert.equal((await http('/api/client/booking',{token:commission.clientKey,data:{day:relativeDay(2),time:'10:00',duration:30}})).status,409);
  assert.equal(DB.prepare('SELECT COUNT(*) AS count FROM commission_handovers').first().count,1);
  assert.equal(DB.prepare('SELECT COUNT(*) AS count FROM payments').first().count,2);
});

test('cancellation closeout records a verified refund and retained funds once',async (t) => {
  const {http,confirmed,DB} = setup(t);
  const record = await confirmed('commission','cancel-deposit');
  const id = (await ok(await http('/api/studio',{studio:true}))).projects.find((entry) => entry.enquiry===record.id).id;
  const base = '/api/v2/studio/projects/'+id+'/';
  const read = async () => ok(await http(base+'production',{studio:true}));
  const command = async (fields) => ({...fields,revision:(await read()).revision,commandId:crypto.randomUUID()});
  const cancel = await command({status:'cancelled',cancellationReason:'Event cancelled'});
  await ok(await http(base+'production',{studio:true,method:'PATCH',data:cancel}));
  const disposition = {refund:'2500.25',method:'mpesa',reference:'cancel-refund',reason:'Refund agreed, retain material cost'};
  const post = (data,studio=true) => http(base+'cancellation-settlement',{studio,data,token:record.clientKey});
  assert.equal((await post(await command(disposition),false)).status,403);
  assert.equal((await post(await command({...disposition,refund:'4000.26'}))).status,409);
  assert.equal((await post(await command({...disposition,reference:'CANCEL-DEPOSIT'}))).status,409);
  assert.equal((await read()).cancellationResolution,null);

  const data = await command(disposition);
  const transactions = await Promise.all([post(data),post(data)]);
  assert.deepEqual(await ok(transactions[0]),await ok(transactions[1]));
  const final = await read();
  assert.equal(final.status,'cancelled');
  assert.equal(final.finances.paidMinor,150000);
  assert.equal(final.cancellationResolution.refund_minor,250025);
  assert.equal(final.cancellationResolution.retained_minor,150000);
  assert.equal(DB.prepare('SELECT COUNT(*) AS count FROM commission_settlements').first().count,1);
  assert.equal((await post(await command(disposition))).status,409);
  const todayEntry = (await ok(await http('/api/studio',{studio:true}))).productionToday.find((entry) => entry.id===id);
  assert.equal(todayEntry.fundsResolved,1);
  const client = await ok(await http('/api/client',{token:record.clientKey}));
  assert.doesNotMatch(JSON.stringify(client),/cancel-refund|Refund agreed|cancellationResolution/);
});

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
