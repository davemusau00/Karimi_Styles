import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

async function frontendAssets(directory) {
  const assets = [];
  for (const entry of await readdir(directory, {withFileTypes:true})) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      assets.push(...await frontendAssets(path));
      continue;
    }
    const type = types[path.slice(path.lastIndexOf('.'))];
    if (!type) throw new Error('Missing content type for ' + path);
    assets.push(['/' + relative('frontend',path).split(sep).join('/'), [type, (await readFile(path)).toString('base64')]]);
  }
  return assets;
}

const assets = Object.fromEntries(await frontendAssets('frontend'));
const domain = await readFile('frontend/data.js', 'utf8');
const server = await readFile('worker/index.js', 'utf8');
const store = await readFile('worker/store.js', 'utf8');
const commission = await readFile('worker/commission.js', 'utf8');
const publicPages = await readFile('worker/public-pages.js','utf8');
await mkdir('dist/server', {recursive:true});
await writeFile('dist/server/index.js', [
  'const WEB_ASSETS = ' + JSON.stringify(assets) + ';',
  domain.replace(/^export /gm, ''),
  store.replace(/^import .*?;\n/gms, '').replace(/^export /gm, ''),
  commission.replace(/^import .*?;\n/gms, '').replace(/^export /gm, ''),
  publicPages.replace(/^import .*?;\n/gms, '').replace(/^export /gm, ''),
  server.replace(/^import .*?;\n/gms, ''),
].join('\n'));
