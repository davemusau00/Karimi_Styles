import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import worker from '../worker/index.js';
import { ownerAuth } from './owner-auth.mjs';
import { fileBucket, vpsServer } from './vps-adapter.mjs';
import { localDatabase } from './local-data.mjs';

test('VPS verifies internal owner sessions, denies forged identity and persists media',async () => {
  const directory = await mkdtemp(join(tmpdir(),'karimi-vps-'));
  const DB = localDatabase();
  const ownerEmail = 'studio@fixture.test';
  const passphrase = 'A fictional 25-char passphrase';
  const auth = ownerAuth(join(directory,'auth.sqlite'),ownerEmail);
  const origin = 'https://atelier.example';
  const app = {fetch(req,env) {
    return new URL(req.url).pathname==='/' ? new Response('<main>Karimi</main>',{
      headers:{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer'},
    }) : worker.fetch(req,env);
  }};
  const server = vpsServer(app,{DB,BUCKET:await fileBucket(join(directory,'media'))},{origin,ownerEmail,auth,release:'fixture'});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    const http = (path,{method,headers,body}={}) => new Promise((resolve,reject) => {
      const form = body instanceof URLSearchParams;
      const req = request({hostname:'127.0.0.1',port:server.address().port,path,method,
        headers:{host:'atelier.example',...(form ? {'content-type':'application/x-www-form-urlencoded'} : {}),...headers}},(res) => {
        const chunks = [];
        res.on('data',(chunk) => chunks.push(chunk));
        res.once('error',reject);
        res.once('end',() => resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers})));
      });
      req.once('error',reject);
      req.end(form ? body.toString() : body);
    });
    const login = (email,password,requestOrigin=origin) => http('/studio/signin',{
      method:'POST',headers:{origin:requestOrigin},body:new URLSearchParams({email,password}),
    });
    assert.equal((await http('/studio/signin')).status,503);
    await auth.setPassword(passphrase);
    const signInPage = await http('/studio/signin');
    assert.equal(signInPage.status,200);
    assert.equal(signInPage.headers.get('referrer-policy'),'same-origin');
    assert.equal((await http('/')).headers.get('referrer-policy'),'same-origin');
    assert.equal((await login(ownerEmail,passphrase,'https://wrong.example')).status,403);
    assert.equal((await login(ownerEmail,passphrase,'null')).status,403);
    assert.equal((await login('someone@fixture.test',passphrase)).status,401);
    assert.equal((await login(ownerEmail,'Wrong passphrase')).status,401);
    assert.equal((await http('/api/studio',{headers:{
      'oai-authenticated-user-id':'forged','oai-authenticated-user-email':ownerEmail,
    }})).status,403);
    const signedIn = await login(ownerEmail,passphrase);
    assert.equal(signedIn.status,303);
    assert.equal(signedIn.headers.get('location'),'/studio#studio/today');
    const cookie = signedIn.headers.get('set-cookie');
    assert.match(cookie,/^__Host-karimi_studio=.*Secure; HttpOnly; SameSite=Strict/);
    const ownerHeaders = {cookie:cookie.split(';')[0]};
    assert.equal((await http('/api/studio',{headers:ownerHeaders})).status,200);
    assert.equal((await http('/api/content',{headers:ownerHeaders})).headers.get('x-karimi-release'),'fixture');
    const bytes = new Uint8Array([255,216,255,224,8,255,217]);
    const uploaded = await http('/api/studio/media',{method:'POST',headers:{...ownerHeaders,origin},body:bytes});
    assert.equal(uploaded.status,201);
    const {image} = await uploaded.json();
    const reopened = await fileBucket(join(directory,'media'));
    const saved = await reopened.get(image);
    assert.deepEqual(new Uint8Array(await new Response(saved.body).arrayBuffer()),bytes);
    assert.equal((await http('/media/'+image)).status,404);
    assert.equal((await http('/media/'+image,{headers:ownerHeaders})).status,200);
    await auth.setPassword('A different fictional passphrase',{rotate:true});
    assert.equal((await http('/api/studio',{headers:ownerHeaders})).status,403);
    const replacement = (await login(ownerEmail,'A different fictional passphrase')).headers.get('set-cookie').split(';')[0];
    assert.equal((await http('/studio/signout',{method:'POST',headers:{origin,cookie:replacement}})).status,303);
    assert.equal((await http('/api/studio',{headers:{cookie:replacement}})).status,403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    auth.close();
    DB.close();
    await rm(directory,{recursive:true,force:true});
  }
});
