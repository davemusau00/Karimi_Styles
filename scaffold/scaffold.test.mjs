import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { features, scopes, plannedRoutes, canTransition, resolveRoute, dispatchExtension } from './catalog.mjs';

const instant = '2030-01-08T09:00:00.000Z';
const future = () => Math.floor(Date.now() / 1000) + 14400;
const schemaFiles = readdirSync(new URL('./schema/',import.meta.url)).sort();

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON');
  db.exec(readFileSync(new URL('../drizzle/0000_atelier.sql',import.meta.url),'utf8'));
  const project = db.prepare('INSERT INTO projects(id,title,tasks,created) VALUES (?,?,?,?)');
  project.run('project-1','Custom crochet','[]',instant);
  project.run('project-2','Another look','[]',instant);
  for (const filename of schemaFiles) db.exec(readFileSync(new URL('./schema/'+filename,import.meta.url),'utf8'));
  return db;
}

test('each planned module has a schema, dependencies are in order, routes and state names are unique', () => {
  const reached = new Set();
  const states = new Set();
  const files = [];
  for (const feature of features) {
    assert.ok(!reached.has(feature.name));
    assert.ok(feature.requires.every((name) => reached.has(name)));
    reached.add(feature.name);
    files.push(...feature.schemas);
    for (const [flow,steps] of Object.entries(feature.transitions)) {
      assert.ok(!states.has(flow));
      states.add(flow);
      assert.ok(Object.values(steps).flat().every((target) => Object.hasOwn(steps,target)));
    }
  }
  assert.deepEqual(files.sort(),schemaFiles);
  assert.equal(new Set(plannedRoutes.map((route) => route.id)).size,plannedRoutes.length);
  assert.equal(new Set(plannedRoutes.map(({method,path}) => method + ' ' + path.replace(/:[^/]+/g,':param'))).size,plannedRoutes.length);
  for (const route of plannedRoutes) {
    assert.ok(scopes.includes(route.scope));
    assert.equal(resolveRoute(route.method,route.path.replace(/:[^/]+/g,'example-123')).definition.id,route.id);
    if (route.path.includes('/studio/')) assert.ok(['owner','assigned-member'].includes(route.scope));
  }
});

test('planned dispatch is opt in and requires the correct principal before any handler executes', async () => {
  const request = new Request('https://atelier.example/api/v2/studio/projects/p-1/costs',{method:'POST'});
  const body = {amountMinor:10000};
  let called = 0;
  const handlers = {'commission.costs': ({params,body}) => {
    assert.equal(params.projectId,'p-1');
    assert.equal(body.amountMinor,10000);
    called++;
    return Response.json({id:'cost-1'},{status:201});
  }};
  const allow = () => ({scope:'owner',subject:'owner-1'});
  assert.equal(await dispatchExtension(request,body,{handlers:{},authorize:allow}),null);
  assert.equal((await dispatchExtension(request,body,{handlers,authorize:() => null})).status,403);
  assert.equal((await dispatchExtension(request,body,{handlers,authorize:() => ({scope:'client-enquiry',subject:'client-1'})})).status,403);
  assert.equal((await dispatchExtension(request,body,{handlers,authorize:allow})).status,201);
  assert.equal(called,1);
  assert.equal(resolveRoute('POST','/api/v2/studio/projects/%2f/costs'),null);
  assert.equal(canTransition('commission','ready','delivered'),true);
  assert.equal(canTransition('commission','delivered','ready'),false);
  assert.equal(canTransition('commission','toString','ready'),false);
});

test('proposed schemas are additive and existing project rows remain readable', (t) => {
  const db = fixture(t);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(db.prepare('SELECT count(*) AS count FROM projects').get().count,2);
  assert.equal(db.prepare("SELECT title FROM projects WHERE id='project-1'").get().title,'Custom crochet');
  assert.equal(db.prepare("SELECT count(*) AS count FROM sqlite_master WHERE type='table'").get().count,66);
});

test('calendar triggers block overlaps and let adjacent slots through', (t) => {
  const db = fixture(t);
  const start = future();
  db.exec("INSERT INTO calendar_resources(id,name,resource_type) VALUES ('room','Studio','room')");
  const insert = db.prepare("INSERT INTO calendar_resource_slots(id,resource_id,starts_utc,ends_utc,status) VALUES (?,'room',?,?,'blocked')");
  insert.run('block-1',start,start+1800);
  assert.throws(() => insert.run('block-2',start+1200,start+2200),/resource_overlap/);
  insert.run('block-3',start+1800,start+3600);
  assert.throws(() => db.prepare('UPDATE calendar_resource_slots SET starts_utc=? WHERE id=?').run(start+1500,'block-3'),/resource_overlap/);
});

test('stock triggers protect a final unit and prevent reductions below active holds', (t) => {
  const db = fixture(t);
  db.exec(`INSERT INTO products(id,slug,title,mode,status,updated_at) VALUES ('piece','piece','Crochet top','ready_to_ship','published','2030-01-08');
    INSERT INTO product_variants(id,product_id,sku,price_minor) VALUES ('v','piece','PIECE-1',420000);
    INSERT INTO stock_items(id,variant_id,kind,sku,label,unit,on_hand) VALUES ('stock','v','finished','PIECE-1','Crochet top','each',1);`);
  const hold = db.prepare("INSERT INTO stock_reservations(id,stock_id,project_id,quantity,status,expires_utc,created_at) VALUES (?,'stock',?,1,'held',?,?)");
  hold.run('one','project-1',future(),instant);
  assert.throws(() => hold.run('two','project-2',future(),instant),/insufficient_available_stock/);
  assert.throws(() => db.exec("UPDATE stock_items SET on_hand=0 WHERE id='stock'"),/stock_is_reserved/);
  db.exec("UPDATE stock_reservations SET status='released' WHERE id='one'");
  hold.run('two','project-2',future(),instant);
});

test('event capacity includes people checked in and promotion cannot overbook', (t) => {
  const db = fixture(t);
  db.prepare("INSERT INTO studio_events(id,slug,title,venue,starts_utc,ends_utc,capacity,status) VALUES ('e','workshop','Crochet workshop','Studio',?,?,1,'published')")
    .run(instant,'2030-01-08T11:00:00.000Z');
  const rsvp = db.prepare("INSERT INTO event_rsvps(id,event_id,name,contact,contact_key,client_token_digest,seats,status,created_at) VALUES (?,'e','Guest','test@example.invalid',?,?,1,?,?)");
  rsvp.run('one','contact-1','a'.repeat(64),'confirmed',instant);
  rsvp.run('two','contact-2','b'.repeat(64),'waitlisted',instant);
  db.exec("UPDATE event_rsvps SET status='attended' WHERE id='one'");
  assert.throws(() => db.exec("UPDATE event_rsvps SET status='confirmed' WHERE id='two'"),/event_capacity_full/);
});

test('approved refunds cannot exceed the receipt even when several requests exist', (t) => {
  const db = fixture(t);
  db.prepare("INSERT INTO enquiries(id,request_id,client_key,kind,name,contact,title,note,created,updated) VALUES ('e','request','legacy-key','commission','Client','test@example.invalid','Order','Custom work',?,?)")
    .run(instant,instant);
  db.prepare("INSERT INTO finance_receipts(id,enquiry_id,method,external_reference,amount_minor,received_at) VALUES ('r','e','mpesa','TEST',15000,?)").run(instant);
  const refund = db.prepare("INSERT INTO finance_refunds(id,receipt_id,command_id,amount_minor,reason,status,created_at) VALUES (?,'r',?,10000,'Change of scope',?,?)");
  refund.run('one','c1','approved',instant);
  refund.run('two','c2','requested',instant);
  assert.throws(() => db.exec("UPDATE finance_refunds SET status='approved' WHERE id='two'"),/refund_amount_exceeds_receipt/);
});
