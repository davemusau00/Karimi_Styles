import './build.mjs';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { clientLinkSecret, localDatabase, localBucket } from './local-data.mjs';

const {default:worker} = await import('../dist/server/index.js');
if (process.env.NODE_ENV === 'production') throw new Error('The local adapter is for preview only.');
mkdirSync('.openai/local',{recursive:true});
const env = {DB:localDatabase('.openai/local/atelier.sqlite'),BUCKET:localBucket(),STUDIO_OWNER_EMAIL:'owner@atelier.test',
  CLIENT_LINK_SECRET:await clientLinkSecret('.openai/local')};
const portFlag = process.argv.indexOf('--port');
const port = Number(process.env.PORT || (portFlag > 0 ? process.argv[portFlag+1] : 3000));
const address = process.env.HOST || '127.0.0.1';
const server = createServer(async (incoming,outgoing) => {
  try {
    const url = new URL(incoming.url,'http://' + incoming.headers.host);
    const headers = new Headers(incoming.headers);
    headers.set('oai-authenticated-user-id','local-owner');
    headers.set('oai-authenticated-user-email',env.STUDIO_OWNER_EMAIL);
    const request = new Request(url,{
      method:incoming.method,headers,
      ...(['GET','HEAD'].includes(incoming.method) ? {} : {body:Readable.toWeb(incoming),duplex:'half'}),
    });
    const result = await worker.fetch(request,env);
    outgoing.writeHead(result.status,Object.fromEntries(result.headers));
    if (result.body) Readable.fromWeb(result.body).pipe(outgoing);
    else outgoing.end();
  } catch {
    outgoing.writeHead(500).end('Preview request failed');
  }
});
server.listen(port,address,() => { console.log('Local: http://' + address + ':' + port + '/'); });
