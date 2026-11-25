import { mkdir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import worker from '../dist/server/index.js';
import { clientLinkSecret, localDatabase } from './local-data.mjs';
import { fileBucket, vpsServer } from './vps-adapter.mjs';
import { ownerAuth } from './owner-auth.mjs';

const directory = process.env.KARIMI_DATA_DIR;
if (!directory || !isAbsolute(directory)) throw new Error('Set KARIMI_DATA_DIR to a dedicated absolute data directory.');
await mkdir(directory,{recursive:true,mode:0o700});
const DB = localDatabase(join(directory,'atelier.sqlite'),{legacyLinkDays:Number(process.env.KARIMI_LEGACY_LINK_DAYS || 180)});
const BUCKET = await fileBucket(join(directory,'media'));
const ownerEmail = process.env.KARIMI_OWNER_EMAIL;
const auth = ownerEmail ? ownerAuth(join(directory,'studio-auth.sqlite'),ownerEmail) : null;
const server = vpsServer(worker,{DB,BUCKET,CLIENT_LINK_SECRET:await clientLinkSecret(directory)},{
  origin:process.env.KARIMI_SITE_ORIGIN,
  ownerEmail,auth,
  release:process.env.KARIMI_RELEASE,
});
server.listen(Number(process.env.KARIMI_PORT || 3000),process.env.KARIMI_BIND || '127.0.0.1',
  () => console.log('Karimi HTTP service ready'));
for (const signal of ['SIGTERM','SIGINT']) {
  process.once(signal,() => server.close(() => {
    DB.close();
    auth?.close();
  }));
}
