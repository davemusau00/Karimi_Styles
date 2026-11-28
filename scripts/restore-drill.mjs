import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, copyFile, cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const databases = ['atelier.sqlite','studio-auth.sqlite'];
const mediaName = /^upload-[a-f0-9]{32}$/;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

async function fileDigest(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

function requireCheck(condition,label) {
  if (!condition) throw new Error('Restore check failed: '+label);
}

async function capture(source,snapshot) {
  await mkdir(snapshot,{mode:0o700});
  for (const name of databases) {
    const database = new DatabaseSync(join(source,name),{readOnly:true});
    try { await backup(database,join(snapshot,name)); }
    finally { database.close(); }
    await chmod(join(snapshot,name),0o600);
  }
  const secret = await readFile(join(source,'client-link.key'),'utf8');
  requireCheck(/^[a-f0-9]{64}$/.test(secret),'client link key format');
  await writeFile(join(snapshot,'client-link.key'),secret,{flag:'wx',mode:0o600});
  const media = join(snapshot,'media');
  await mkdir(media,{mode:0o700});
  const entries = await readdir(join(source,'media'),{withFileTypes:true});
  for (const entry of entries) {
    if (!entry.isFile() || !mediaName.test(entry.name)) continue;
    await copyFile(join(source,'media',entry.name),join(media,entry.name));
    await chmod(join(media,entry.name),0o600);
  }
}

async function verifySnapshotCopy(snapshot,restored) {
  const auth = new DatabaseSync(join(restored,'studio-auth.sqlite'),{readOnly:true});
  try {
    requireCheck(auth.prepare('PRAGMA integrity_check').get().integrity_check==='ok','owner database integrity');
    requireCheck(Boolean(auth.prepare('SELECT 1 FROM studio_owner WHERE singleton=1').get()),'enrolled Studio owner');
  } finally { auth.close(); }
  const media = await readdir(join(snapshot,'media'));
  for (const name of [...databases,'client-link.key',...media.map((name) => join('media',name))]) {
    requireCheck(await fileDigest(join(snapshot,name))===await fileDigest(join(restored,name)),'snapshot file copied');
  }
  return media.length;
}

function recoverActiveLink(DB,secret) {
  const rows = DB.prepare(`SELECT e.id,e.request_id,l.source,l.command_id,l.token_digest
    FROM enquiry_client_links l JOIN enquiries e ON e.id=l.enquiry_id
    WHERE l.source IN ('intake','replacement') AND l.revoked_at IS NULL
      AND l.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') ORDER BY l.rowid DESC`).all().results;
  for (const row of rows) {
    const scope = row.source==='intake' ? 'intake:'+row.request_id : 'replacement:'+row.id+':'+row.command_id;
    const token = createHmac('sha256',secret).update(scope).digest('hex').slice(0,48);
    if (sha256(token)===row.token_digest) return {id:row.id,token};
  }
  return null;
}

async function runDrill(snapshot,restored) {
  for (const name of await readdir(snapshot)) {
    await cp(join(snapshot,name),join(restored,name),{recursive:true,force:false,errorOnExist:true});
  }
  const copiedMedia = await verifySnapshotCopy(snapshot,restored);
  const appFile = (path) => pathToFileURL(resolve(path)).href;
  const {default:worker} = await import(appFile('dist/server/index.js'));
  const {localDatabase} = await import(appFile('scripts/local-data.mjs'));
  const {fileBucket} = await import(appFile('scripts/vps-adapter.mjs'));
  const DB = localDatabase(join(restored,'atelier.sqlite'));
  const bucket = await fileBucket(join(restored,'media'));
  const secret = await readFile(join(restored,'client-link.key'),'utf8');
  const env = {DB,BUCKET:bucket,CLIENT_LINK_SECRET:secret,STUDIO_OWNER_EMAIL:'restore@fixture.test'};
  // These in-process requests never reach a deployed listener or a customer.
  const request = (path,{owner=false,token,data,photo}={}) => worker.fetch(new Request('https://restore.fixture.test'+path,{
    method:data || photo ? 'POST' : 'GET',
    headers:{
      ...(owner ? {'oai-authenticated-user-id':'restore-drill','oai-authenticated-user-email':env.STUDIO_OWNER_EMAIL} : {}),
      ...(token ? {'x-client-key':token} : {}),
      ...(data ? {'Content-Type':'application/json'} : {}),
    },
    body:photo || (data ? JSON.stringify(data) : undefined),
  }),env);
  const json = async (path,options,status=200) => {
    const response = await request(path,options);
    requireCheck(response.status===status,'expected route status for '+path.split('/').slice(0,3).join('/'));
    return response.json();
  };
  const bytes = async (path) => {
    const response = await request(path);
    requireCheck(response.ok && response.headers.get('content-type')?.startsWith('image/'),'published photo opens');
    return new Uint8Array(await response.arrayBuffer());
  };
  try {
    requireCheck(DB.prepare('PRAGMA integrity_check').first().integrity_check==='ok','business database integrity');
    const {enquiries} = await json('/api/studio',{owner:true});
    const existing = recoverActiveLink(DB,secret);
    let saved = existing ? enquiries.find(({id}) => id===existing.id) : enquiries[0];
    let token = existing?.token;
    let enquiry = 'restored saved enquiry';
    let link = existing ? 'restored active client link' : 'link issued in the isolated restore';
    if (!saved) {
      const fixture = await json('/api/enquiries',{data:{
        requestId:randomUUID(),kind:'commission',title:'Restore fixture',name:'Test client',contact:'restore@example.test',note:'Restore check.',
      }},201);
      saved = {id:fixture.id};
      enquiry = 'fixture added to the isolated restore';
      link = 'fixture link';
      token = fixture.clientKey;
    }
    if (!token) {
      const replacement = await json('/api/v2/studio/enquiries/'+saved.id+'/client-links',{owner:true,
        data:{commandId:randomUUID(),currentLinkId:saved.clientLink?.id || null}},201);
      token = replacement.clientKey;
    }
    const client = await json('/api/client',{token});
    requireCheck(client.record.id===saved.id,'client link opens its exact enquiry');
    requireCheck((await request('/api/studio')).status===403,'anonymous Studio denied');

    const {looks} = await json('/api/content');
    const publishedUpload = looks.find(({image}) => mediaName.test(image));
    const look = publishedUpload || looks[0];
    const path = look ? (publishedUpload ? '/media/'+look.image : '/assets/'+look.image+'.webp') : '/assets/hero.webp';
    const published = await bytes(path);
    let photo = publishedUpload ? 'restored published upload' : look ? 'bundled published look' : 'bundled public hero';
    if (!publishedUpload) {
      const uploaded = await json('/api/studio/media',{owner:true,photo:published},201);
      await json('/api/studio/looks',{owner:true,data:{
        title:'Restore photo fixture',description:'Published only inside the restore drill.',alt:'Photo fixture',
        kind:'archive',status:'published',image:uploaded.image,revision:0,
      }});
      const secondMedia = await mkdtemp(join(restored,'media-check-'));
      await copyFile(join(restored,'media',uploaded.image),join(secondMedia,uploaded.image));
      env.BUCKET = await fileBucket(secondMedia);
      requireCheck(sha256(await bytes('/media/'+uploaded.image))===sha256(published),'restored disk-backed photo fixture matches');
      photo += ' and a restored disk-backed upload fixture';
    }
    return {enquiry,link,photo,copiedMedia};
  } finally { DB.close(); }
}

const [sourceArgument,snapshotArgument] = process.argv.slice(2);
requireCheck(sourceArgument && snapshotArgument && isAbsolute(sourceArgument) && isAbsolute(snapshotArgument),
  'provide absolute source and new checkpoint directories');
const source = await realpath(sourceArgument);
const snapshot = join(await realpath(dirname(snapshotArgument)),basename(resolve(snapshotArgument)));
const fromSource = relative(source,snapshot);
requireCheck(fromSource.startsWith('..'+(process.platform==='win32' ? '\\' : '/')) || isAbsolute(fromSource),
  'checkpoint must be outside the live data directory');
const temporary = await realpath(tmpdir());
const restored = await mkdtemp(join(temporary,'karimi-restore-'));
try {
  await capture(source,snapshot);
  const result = await runDrill(snapshot,restored);
  const proof = {...result,verifiedAt:new Date().toISOString()};
  await writeFile(join(snapshot,'restore-proof.json'),JSON.stringify(proof,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify(proof));
} finally {
  if (dirname(restored)===temporary && basename(restored).startsWith('karimi-restore-')) {
    await rm(restored,{recursive:true,force:true});
  }
}
