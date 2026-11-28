import { AtelierError, AtelierStore } from './store.js';
import { clientProduction, commissionToday, decideProductionChange, readProduction, writeProduction } from './commission.js';
import { isPublicDiscoveryPath, publicPageMetadata, servePublicDiscovery } from './public-pages.js';

const security = {
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; object-src 'none'; form-action 'self'; base-uri 'none'",
};

function responseJson(value, status = 200) {
  return Response.json(value,{status,headers:{...security,'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
}

function owner(request, env) {
  const userId = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  return (userId && email && email === env.STUDIO_OWNER_EMAIL?.trim().toLowerCase()) ? userId : null;
}

async function boundedBody(request, limit) {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > limit) throw new AtelierError(413,'This file or form is too large.');
  if (!request.body) throw new AtelierError(400,'Send the form again.');
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new AtelierError(413,'This file or form is too large.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk,offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function bodyJson(request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    throw new AtelierError(415,'Send this request from the website.');
  }
  const bytes = await boundedBody(request,16384);
  let form;
  try { form = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new AtelierError(400,'The form could not be read.'); }
  if (!form || typeof form !== 'object' || Array.isArray(form)) throw new AtelierError(400,'Send the form again.');
  return form;
}

function enforceOrigin(request, url) {
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  if ((origin && origin !== url.origin) || fetchSite === 'cross-site') throw new AtelierError(403,'Send this request from the website.');
}

async function fingerprint(request) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return null;
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(hash),(byte) => byte.toString(16).padStart(2,'0')).join('');
}

async function saveImage(request, env) {
  if (!env.BUCKET) throw new AtelierError(503,'Image storage is unavailable. Try again shortly.');
  const data = await boundedBody(request,8*1024*1024);
  const png = data.length > 24 && [137,80,78,71,13,10,26,10].every((byte,i) => data[i] === byte);
  const jpg = data.length > 4 && data[0]===255 && data[1]===216 && data[2]===255;
  const webp = data.length > 18 && String.fromCharCode(...data.slice(0,4))==='RIFF' && String.fromCharCode(...data.slice(8,12))==='WEBP';
  const type = png ? 'image/png' : jpg ? 'image/jpeg' : webp ? 'image/webp' : null;
  if (!type) throw new AtelierError(400,'Choose a JPEG, PNG or WebP photo.');
  const image = 'upload-' + crypto.randomUUID().replaceAll('-','');
  await env.BUCKET.put(image,data,{httpMetadata:{contentType:type}});
  return responseJson({image},201);
}

async function serveMedia(request, url, env, actor, store) {
  const name = url.pathname.slice('/media/'.length);
  if (!['GET','HEAD'].includes(request.method) || !/^upload-[a-f0-9]{32}$/.test(name)) return new Response('Not found',{status:404});
  if (!actor && !await store.hasPublicImage(name)) return new Response('Not found',{status:404});
  const object = await env.BUCKET?.get(name);
  if (!object) return new Response('Not found',{status:404});
  const headers = new Headers({...security,'Cache-Control':'private, no-store'});
  object.writeHttpMetadata(headers);
  return new Response(request.method === 'HEAD' ? null : object.body,{headers});
}

async function serveAPI(request,url,env,actor,store) {
  const {pathname:path} = url;
  const get = request.method === 'GET';
  if (path.startsWith('/api/v2/studio/enquiries/') || path.startsWith('/api/v2/client/enquiry/quotes/')) {
    return serveEnquiryOperations(request,url,actor,store);
  }
  if (path.startsWith('/api/v2/')) return serveCommission(request,url,actor,store);
  if (!get && request.method !== 'POST') throw new AtelierError(405,'This action is unavailable.');
  if (!get) enforceOrigin(request,url);
  if (path === '/api/health' && get) {
    await store.first('SELECT id FROM website LIMIT 1');
    return responseJson({status:'ready'});
  }
  if (path === '/api/content' && get) return responseJson({...await store.content(),studio:Boolean(actor)});
  if (path === '/api/enquiries' && !get) {
    const data = await bodyJson(request);
    if (data.website) throw new AtelierError(400,'The enquiry could not be sent.');
    return responseJson(await store.intake(data,actor,actor ? null : await fingerprint(request)),201);
  }
  if (path.startsWith('/api/client')) {
    const token = request.headers.get('x-client-key');
    if (path === '/api/client' && get) {
      const client = await store.client(token);
      const production = client.record.kind==='commission' && client.record.stage==='confirmed'
        ? await clientProduction(store,token) : null;
      return responseJson({...client,production});
    }
    if (path === '/api/client/accept' && !get) await store.accept(token,await bodyJson(request));
    else if (path === '/api/client/request-quote' && !get) await store.requestQuoteUpdate(token,await bodyJson(request));
    else if (path === '/api/client/availability' && get) {
      const record = await store.clientRecord(token);
      return responseJson(await store.availability(url.searchParams.get('day'),url.searchParams.get('duration'),record));
    } else if (path === '/api/client/booking' && !get) {
      const record = await store.clientRecord(token);
      await store.setBooking(record,await bodyJson(request),false);
    } else throw new AtelierError(404,'This client action is unavailable.');
    return responseJson({saved:true});
  }
  if (!path.startsWith('/api/studio')) throw new AtelierError(404,'This page is unavailable.');
  if (!actor) throw new AtelierError(403,'Sign in with the studio owner account.');
  if (path === '/api/studio' && get) {
    const [studio,productionToday] = await Promise.all([store.studio(),commissionToday(store)]);
    return responseJson({...studio,productionToday,internalSignIn:Boolean(env.STUDIO_INTERNAL_SIGNIN)});
  }
  if (path === '/api/studio/media' && !get) return saveImage(request,env);
  if (path === '/api/studio/projects' && !get) return responseJson(await store.newProject(await bodyJson(request)),201);
  if (path === '/api/studio/website' && !get) await store.saveWebsite(await bodyJson(request));
  else {
    const enquiry = path.match(/^\/api\/studio\/enquiries\/(KAR-[A-F0-9]{16})\/(quote|confirm|balance|status|booking|availability)$/);
    const project = path.match(/^\/api\/studio\/projects\/(P-[A-F0-9]{16})\/steps$/);
    const look = path.match(/^\/api\/studio\/looks(?:\/(L-[A-F0-9]{16}|yellow|black|bloom|scarlet))?$/);
    if (enquiry) {
      const [,id,action] = enquiry;
      if (action === 'availability' && get) {
        return responseJson(await store.availability(url.searchParams.get('day'),url.searchParams.get('duration'),await store.enquiry(id)));
      }
      if (get || action === 'availability') throw new AtelierError(405,'This action is unavailable.');
      const data = await bodyJson(request);
      if (action === 'quote') await store.quote(id,data);
      if (action === 'confirm') await store.confirm(id,data,actor);
      if (action === 'balance') await store.balance(id,data,actor);
      if (action === 'status') await store.status(id,data);
      if (action === 'booking') await store.setBooking(await store.enquiry(id),data,true);
    } else if (project && !get) await store.step(project[1],await bodyJson(request));
    else if (look && !get) return responseJson(await store.saveLook(look[1],await bodyJson(request),env.BUCKET));
    else throw new AtelierError(404,'This studio action is unavailable.');
  }
  return responseJson({saved:true});
}

async function serveEnquiryOperations(request,url,actor,store) {
  const path = url.pathname;
  const method = request.method;
  const document = path.match(/^\/api\/v2\/client\/enquiry\/quotes\/([1-9][0-9]{0,14})$/);
  if (document) {
    if (method!=='GET') throw new AtelierError(405,'This action is unavailable.');
    const quote = await store.clientQuote(request.headers.get('x-client-key'),Number(document[1]));
    const amount = (minor) => (minor/100).toFixed(2);
    const created = new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeZone:'Africa/Nairobi'}).format(new Date(quote.created));
    const text = [
      'KARIMI STYLES','Quote · '+quote.enquiryId+' · Version '+quote.version,'Issued '+created,
      quote.expires_at ? 'Valid through '+quote.expires_at.slice(0,10)+' (Nairobi time)' : '',
      '',quote.title,quote.note,'','Total: KSh '+amount(quote.total),'Deposit: KSh '+amount(quote.deposit),
      'Balance after deposit: KSh '+amount(quote.total-quote.deposit),
    ].join('\n');
    return new Response(text,{headers:{...security,'Cache-Control':'private, no-store','X-Robots-Tag':'noindex',
      'Content-Type':'text/plain; charset=utf-8',
      'Content-Disposition':`attachment; filename="karimi-quote-${quote.enquiryId}-v${quote.version}.txt"`}});
  }
  if (!path.startsWith('/api/v2/studio/enquiries/')) throw new AtelierError(404,'This page is unavailable.');
  if (!actor) throw new AtelierError(403,'Sign in with the studio owner account.');
  enforceOrigin(request,url);
  const match = path.match(/^\/api\/v2\/studio\/enquiries\/(KAR-[A-F0-9]{16})\/(follow-up|client-links)(?:\/([0-9a-f-]{36})\/revoke)?$/);
  if (!match) throw new AtelierError(404,'This studio action is unavailable.');
  const [,id,action,linkId] = match;
  if (action==='follow-up' && !linkId && method==='PUT') return responseJson(await store.saveFollowup(id,await bodyJson(request)));
  if (action==='client-links' && method==='POST') {
    if (!linkId) return responseJson(await store.replaceClientLink(id,await bodyJson(request),actor),201);
    await store.revokeClientLink(id,linkId,actor);
    return responseJson({saved:true});
  }
  throw new AtelierError(405,'This action is unavailable.');
}

async function serveCommission(request,url,actor,store) {
  const path = url.pathname;
  const method = request.method;
  const token = request.headers.get('x-client-key');
  if (method !== 'GET') enforceOrigin(request,url);
  if (path === '/api/v2/client/change-orders' && method==='GET') return responseJson(await clientProduction(store,token));
  const decision = path.match(/^\/api\/v2\/client\/change-orders\/([0-9a-f-]{36})\/(accept|decline)$/);
  if (decision && method==='POST') {
    return responseJson(await decideProductionChange(store,{token,changeId:decision[1],
      decision:decision[2]==='accept' ? 'accepted' : 'declined',data:await bodyJson(request)}));
  }
  if (!path.startsWith('/api/v2/studio/')) throw new AtelierError(404,'This page is unavailable.');
  if (!actor) throw new AtelierError(403,'Sign in with the studio owner account.');
  const match = path.match(/^\/api\/v2\/studio\/projects\/(P-[A-F0-9]{16})\/(production|measurements|fitting-notes|costs|quality-checks|handover|change-orders|settlements|cancellation-settlement)(?:\/([0-9a-f-]{36})\/withdraw)?$/);
  if (!match) throw new AtelierError(404,'This studio action is unavailable.');
  const [,id,action,changeId] = match;
  if (changeId) {
    if (action!=='change-orders' || method!=='POST') throw new AtelierError(405,'This action is unavailable.');
    return responseJson(await decideProductionChange(store,{id,owner:actor,changeId,decision:'withdrawn',data:await bodyJson(request)}));
  }
  if (action==='production' && method==='GET') return responseJson(await readProduction(store,id));
  if (method !== (action==='production' ? 'PATCH' : 'POST')) throw new AtelierError(405,'This action is unavailable.');
  return responseJson(await writeProduction(store,id,actor,action,await bodyJson(request)));
}

function frontendResponse(request,url,assets) {
  if (!['GET','HEAD'].includes(request.method)) return new Response('Method not allowed',{status:405});
  const privateShell = ['/studio','/studio/','/client','/client/'].includes(url.pathname);
  const path = url.pathname==='/' || privateShell ? '/index.html' : url.pathname;
  if (!Object.hasOwn(assets,path)) return new Response('Not found',{status:404,headers:security});
  const [type,base64] = assets[path];
  const headers = {...security,'Content-Type':type,'Cache-Control':path.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache'};
  if (path==='/index.html' && url.pathname!=='/') {
    headers['X-Robots-Tag'] = 'noindex, nofollow';
    headers['Cache-Control'] = 'private, no-store';
  }
  if (request.method==='HEAD') return new Response(null,{headers});
  const bytes = Uint8Array.from(atob(base64),(character) => character.charCodeAt(0));
  if (url.pathname!=='/') return new Response(bytes,{headers});
  const metadata = publicPageMetadata(new URL('/',url),{
    title:'Karimi Styles — The Living Atelier',
    description:'Explore the collection, request a custom piece and step inside the Karimi Styles atelier.',
    image:'/assets/hero.webp',imageAlt:'Editorial portrait from the Karimi Styles atelier',
  });
  const home = new TextDecoder().decode(bytes)
    .replace('<meta name="robots" content="noindex,nofollow">',metadata);
  return new Response(home,{headers});
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    const actor = owner(request,env);
    try {
      if (url.pathname==='/studio/signin' && request.method==='GET') {
        return new Response(null,{status:302,headers:{
          Location:new URL('/signin-with-chatgpt?return_to=%2Fstudio%23studio%2Ftoday',url).href,
          'X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store',
        }});
      }
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/') || isPublicDiscoveryPath(url.pathname)) {
        if (!env.DB) throw new AtelierError(503,'The studio is temporarily unavailable.');
        const store = new AtelierStore(env.DB,env.CLIENT_LINK_SECRET);
        if (isPublicDiscoveryPath(url.pathname)) return await servePublicDiscovery(request,url,store,security);
        if (url.pathname.startsWith('/media/')) return await serveMedia(request,url,env,actor,store);
        return await serveAPI(request,url,env,actor,store);
      }
      return frontendResponse(request,url,typeof WEB_ASSETS === 'undefined' ? {} : WEB_ASSETS);
    } catch (error) {
      if (error instanceof AtelierError) return responseJson({error:error.message},error.status);
      const reason = String(error?.message);
      if (reason.includes('appointment_overlap')) return responseJson({error:'That time was just booked. Choose another slot.'},409);
      if (reason.includes('commission_booking_closed')) return responseJson({error:'This commission is closed for bookings.'},409);
      if (reason.includes('commission_record_settlement')) return responseJson({error:'Record any remaining funds from the commission Production view.'},409);
      if (reason.includes('commission_payment_reference') || reason.includes('UNIQUE constraint failed: payments.reference')
          || reason.includes('UNIQUE constraint failed: commission_settlements.reference')) {
        return responseJson({error:'That payment reference has already been recorded.'},409);
      }
      console.error('Karimi request failed',request.method,url.pathname.split('/').slice(0,4).join('/'),error?.name);
      return responseJson({error:'The request could not be completed. Try again shortly.'},500);
    }
  },
};
