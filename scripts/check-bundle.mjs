import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';

for (const [path,type] of [
  ['/','text/html'], ['/app.js','text/javascript'], ['/production.js','text/javascript'],
  ['/styles.css','text/css'], ['/assets/hero.webp','image/webp'],
]) {
  const result = await worker.fetch(new Request('https://atelier.example'+path),{});
  assert.equal(result.status,200,path);
  assert.ok(result.headers.get('content-type').startsWith(type),path);
}

const home = await worker.fetch(new Request('https://atelier.example/'),{});
const html = await home.text();
assert.match(html,/<link rel="canonical" href="https:\/\/atelier\.example\/">/);
assert.doesNotMatch(html,/noindex/);
for (const path of ['/client','/studio','/index.html']) {
  const page = await worker.fetch(new Request('https://atelier.example'+path),{});
  assert.equal(page.status,200,path);
  assert.match(page.headers.get('x-robots-tag'),/noindex/,path);
  assert.match(await page.text(),/noindex,nofollow/,path);
}
