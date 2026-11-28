import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { mkdir, open, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const imageTypes = ['image/png','image/jpeg','image/webp'];
const mediaKey = /^upload-[a-f0-9]{32}$/;

export async function fileBucket(directory) {
  await mkdir(directory,{recursive:true,mode:0o700});
  const file = (key) => {
    if (!mediaKey.test(key)) throw new Error('Invalid media key.');
    return join(directory,key);
  };
  return {
    async put(key,body,{httpMetadata}) {
      const type = imageTypes.indexOf(httpMetadata.contentType);
      if (type<0) throw new Error('Invalid media type.');
      const target = file(key);
      const pending = target + '.' + crypto.randomUUID() + '.tmp';
      try {
        await writeFile(pending,Buffer.concat([Buffer.from([type]),Buffer.from(body)]),{mode:0o600,flag:'wx'});
        await rename(pending,target);
      } catch (error) {
        await unlink(pending).catch(() => {});
        throw error;
      }
    },
    async head(key) {
      try { return await stat(file(key)); }
      catch (error) { if (error.code==='ENOENT') return null; throw error; }
    },
    async get(key) {
      const path = file(key);
      let handle;
      try { handle = await open(path,'r'); }
      catch (error) { if (error.code==='ENOENT') return null; throw error; }
      const metadata = Buffer.alloc(1);
      try {
        const {bytesRead} = await handle.read(metadata,0,1,0);
        if (!bytesRead || !imageTypes[metadata[0]]) throw new Error('Invalid stored media.');
      } finally {
        await handle.close();
      }
      return {
        get body() { return Readable.toWeb(createReadStream(path,{start:1})); },
        writeHttpMetadata(headers) { headers.set('Content-Type',imageTypes[metadata[0]]); },
      };
    },
  };
}

function wantsIdentity(path) {
  return path==='/api/content' || path==='/api/enquiries' || path.startsWith('/api/studio')
    || path.startsWith('/api/v2/studio/') || path.startsWith('/media/');
}

function signInPage(res,status=200,message='') {
  res.writeHead(status,{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'Referrer-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow',...(status===429 ? {'Retry-After':'600'} : {}),
  }).end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Sign in to Karimi Studio</title><link rel="stylesheet" href="/styles.css"></head><body>
    <main class="client-shell"><a href="/" aria-label="Karimi Styles"><img class="wordmark" src="/assets/wordmark.webp" alt="Karimi Styles"></a>
    <section class="panel padded"><h1>Sign in to Studio</h1>${message ? '<p role="alert">'+message+'</p>' : ''}
    ${status===503 ? '' : `<form class="production-form" method="post" action="/studio/signin">
      <label>Owner email<input name="email" type="email" autocomplete="username" maxlength="254" required></label>
      <label>Passphrase<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label>
      <button type="submit" class="button primary">Sign in</button>
    </form>`}<a class="text-button" href="/">Back to Karimi Styles</a></section></main></body></html>`);
}

async function studioAccess(incoming,outgoing,path,origin,auth,clientIP) {
  if (incoming.method==='GET' && path==='/studio/signin') {
    if (auth?.session(incoming.headers.cookie)) outgoing.writeHead(303,{Location:'/studio#studio/today','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}).end();
    else if (auth?.ready()) signInPage(outgoing);
    else signInPage(outgoing,503,'Studio sign-in is unavailable.');
    return;
  }
  if (incoming.method!=='POST') {
    outgoing.writeHead(405,{'Cache-Control':'no-store'}).end();
    return;
  }
  if (incoming.headers.origin!==origin.origin || incoming.headers['sec-fetch-site']==='cross-site') {
    outgoing.writeHead(403,{'Cache-Control':'no-store'}).end();
    return;
  }
  if (path==='/studio/signout') {
    const cookie = auth?.signOut(incoming.headers.cookie);
    outgoing.writeHead(303,{Location:'/', 'Cache-Control':'no-store',...(cookie ? {'Set-Cookie':cookie} : {})}).end();
    return;
  }
  if (!auth?.ready()) {
    signInPage(outgoing,503,'Studio sign-in is unavailable.');
    return;
  }
  if (incoming.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded') {
    outgoing.writeHead(415,{'Cache-Control':'no-store'}).end();
    return;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of incoming) {
    size += chunk.length;
    if (size>4096) {
      outgoing.writeHead(413,{'Cache-Control':'no-store'}).end();
      return;
    }
    chunks.push(chunk);
  }
  const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const result = await auth.signIn(form.get('email'),form.get('password'),clientIP);
  if (result.status===303) {
    outgoing.writeHead(303,{Location:'/studio#studio/today','Set-Cookie':result.cookie,'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}).end();
  } else {
    const message = {401:'The email or passphrase was incorrect.',429:'Too many attempts. Try again in ten minutes.',503:'Studio sign-in is unavailable.'};
    signInPage(outgoing,result.status,message[result.status]);
  }
}

export function vpsServer(worker,env,options) {
  const origin = new URL(options.origin);
  if (origin.protocol!=='https:' || origin.origin!==options.origin) throw new Error('Set KARIMI_SITE_ORIGIN to its HTTPS origin.');
  const ownerEmail = options.ownerEmail?.trim().toLowerCase();
  return createServer(async (incoming,outgoing) => {
    try {
      if (incoming.headers.host !== origin.host || !incoming.url.startsWith('/') || incoming.url.startsWith('//')) {
        outgoing.writeHead(421,{'Cache-Control':'no-store'}).end('Host unavailable');
        return;
      }
      const url = new URL(incoming.url,origin);
      if (url.origin!==origin.origin) {
        outgoing.writeHead(400,{'Cache-Control':'no-store'}).end('Invalid request');
        return;
      }
      const suppliedIP = incoming.headers['x-karimi-client-ip'];
      const clientIP = isIP(suppliedIP || '') ? suppliedIP : incoming.socket.remoteAddress;
      if (url.pathname==='/studio/signin' || url.pathname==='/studio/signout') {
        await studioAccess(incoming,outgoing,url.pathname,origin,options.auth,clientIP || 'unknown');
        return;
      }
      const headers = new Headers(incoming.headers);
      headers.delete('oai-authenticated-user-id');
      headers.delete('oai-authenticated-user-email');
      headers.delete('cf-connecting-ip');
      if (isIP(clientIP || '')) headers.set('cf-connecting-ip',clientIP);
      headers.delete('x-karimi-client-ip');
      const verified = wantsIdentity(url.pathname) && options.auth?.session(headers.get('cookie'));
      if (verified) {
        headers.set('oai-authenticated-user-id',verified.id);
        headers.set('oai-authenticated-user-email',verified.email);
      }
      headers.delete('cookie');
      const request = new Request(url,{
        method:incoming.method,headers,
        ...(['GET','HEAD'].includes(incoming.method) ? {} : {body:Readable.toWeb(incoming),duplex:'half'}),
      });
      const result = await worker.fetch(request,{...env,STUDIO_OWNER_EMAIL:ownerEmail,STUDIO_INTERNAL_SIGNIN:true});
      const responseHeaders = Object.fromEntries(result.headers);
      if (['/','/index.html','/studio','/studio/','/client','/client/'].includes(url.pathname) &&
          result.headers.get('content-type')?.startsWith('text/html')) {
        // Native Studio forms need the browser to send an Origin on same-origin POSTs.
        responseHeaders['referrer-policy'] = 'same-origin';
      }
      if (options.release) responseHeaders['X-Karimi-Release'] = options.release;
      outgoing.writeHead(result.status,responseHeaders);
      if (result.body) await pipeline(Readable.fromWeb(result.body),outgoing);
      else outgoing.end();
    } catch {
      if (!outgoing.headersSent && !outgoing.destroyed) outgoing.writeHead(500,{'Cache-Control':'no-store'}).end('Request unavailable');
      else outgoing.destroy();
    }
  });
}
