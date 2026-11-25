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
