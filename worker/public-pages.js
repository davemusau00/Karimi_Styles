import { collectionPath, money, publicLookPath } from '../frontend/data.js';

const publicEscape = (value) => String(value ?? '').replace(/[&<>"']/g,(char) =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[char]);
const publicImage = (name) => name.startsWith('upload-') ? '/media/'+encodeURIComponent(name) : '/assets/'+encodeURIComponent(name)+'.webp';
const publicLookKind = {commission:'Made to order',archive:'Lookbook',order:'Available to request'};
const collectionTitle = 'The collection';
const collectionDescription = 'Texture, colour and pieces with a point of view from the Karimi Styles atelier.';

export function publicPageMetadata(url,{title,description,image,imageAlt}) {
  const stringify = (text) => publicEscape(text);
  const card = new URL(image,url.origin).href;
  return `<link rel="canonical" href="${stringify(url.href)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Karimi Styles">
  <meta property="og:title" content="${stringify(title)}">
  <meta property="og:description" content="${stringify(description)}">
  <meta property="og:url" content="${stringify(url.href)}">
  <meta property="og:image" content="${stringify(card)}">
  <meta property="og:image:alt" content="${stringify(imageAlt)}">
  <meta name="twitter:card" content="summary_large_image">`;
}

function publicDocument(origin,path,entry,body) {
  const title = entry.title + ' — Karimi Styles';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="theme-color" content="#f7f0e7">
    <title>${publicEscape(title)}</title><meta name="description" content="${publicEscape(entry.description)}">
    ${publicPageMetadata(new URL(path,origin),{...entry,title})}
    <link rel="icon" href="/assets/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/styles.css">
    </head><body><a class="skip" href="#main">Skip to content</a><div class="public">
    <header class="public-header"><a class="public-logo" href="/" aria-label="Karimi Styles home">
    <img class="wordmark" src="/assets/wordmark.webp" alt="Karimi Styles"></a>
    <nav class="public-nav" aria-label="Main navigation"><a href="${collectionPath}">Collection</a>
    <a href="/#home/atelier">Atelier</a><a href="/#home/bookings">Book Karimi</a><a href="/#home/journal">Journal</a></nav>
    <a class="studio-entry" href="/studio/signin">Studio</a></header>
    <main id="main" tabindex="-1">${body}</main>
    <footer class="public-footer page-gutter"><a href="/" aria-label="Karimi Styles home"><img class="wordmark" src="/assets/wordmark-reverse.webp" alt="Karimi Styles"></a>
    <div><a href="${collectionPath}">Collection</a><a href="/#home/bookings">Book Karimi</a></div>
    <p>Karimi Styles · With love, Karimi</p></footer></div></body></html>`;
}

function collectionCard(look) {
  return `<a class="look-card" href="${publicLookPath(look.id)}">
    <div class="look-photo"><img src="${publicImage(look.image)}" alt="${publicEscape(look.alt)}" loading="lazy" decoding="async"></div>
    <div class="look-info"><div><div class="small-label">${publicLookKind[look.kind]}</div>
    <h2>${publicEscape(look.title)}</h2></div></div></a>`;
}

export function isPublicDiscoveryPath(path) {
  return path==='/robots.txt' || path==='/sitemap.xml' || path==='/collections' ||
    path.startsWith('/collections/') || path.startsWith('/looks/');
}

export async function servePublicDiscovery(request,url,store,headers) {
  const {pathname:path,origin} = url;
  const output = (text,type,status=200,extra={}) => new Response(request.method==='HEAD' ? null : text,{
    status,headers:{...headers,'Content-Type':type,'Cache-Control':'no-cache',...extra},
  });
  const htmlType = 'text/html; charset=utf-8';
  const textType = 'text/plain; charset=utf-8';
  if (!['GET','HEAD'].includes(request.method)) {
    return output('Method not allowed',textType,405,{Allow:'GET, HEAD'});
  }
  const redirect = (canonical) => output(null,textType,308,{Location:canonical});
  const missingPage = () => output('Page not found',textType,404,{'X-Robots-Tag':'noindex'});
  if (path==='/robots.txt') return output(`User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`,textType);
  if (path==='/collections' || path==='/collections/' || path===collectionPath+'/') return redirect(collectionPath);
  const match = path.match(/^\/looks\/([A-Za-z0-9-]{1,40})\/?$/);
  if (path!=='/sitemap.xml' && path!==collectionPath && !match) return missingPage();
  const {looks} = await store.content();
  if (path==='/sitemap.xml') {
    const paths = ['/',collectionPath,...looks.map(({id}) => publicLookPath(id))];
    return output(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      paths.map((entry) => '  <url><loc>'+publicEscape(origin+entry)+'</loc></url>').join('\n')+'\n</urlset>\n',
    'application/xml; charset=utf-8');
  }
  if (path===collectionPath) {
    const entry = {
      title:collectionTitle,description:collectionDescription,
      image:looks[0] ? publicImage(looks[0].image) : '/assets/hero.webp',
      imageAlt:looks[0]?.alt || 'Karimi Styles editorial portrait',
    };
    const body = `<section class="collection page-gutter discovery-collection" aria-labelledby="collection-heading">
      <div class="editorial-heading"><h1 id="collection-heading">${collectionTitle}</h1><p>${collectionDescription}</p></div>
      <div class="look-grid">${looks.length ? looks.map(collectionCard).join('') : '<p>New looks are on the way.</p>'}</div></section>`;
    return output(publicDocument(origin,collectionPath,entry,body),htmlType);
  }
  const look = looks.find(({id}) => id.toLowerCase()===match[1].toLowerCase());
  if (!look) return missingPage();
  const canonical = publicLookPath(look.id);
  if (path!==canonical) return redirect(canonical);
  const entry = {title:look.title,description:look.description,image:publicImage(look.image),imageAlt:look.alt};
  const extraImages = look.id==='yellow' && look.image==='yellow' ? ['yellow-back','yellow-detail'] : [];
  const body = `<section class="atelier page-gutter discovery-look" aria-labelledby="look-heading">
    <div><div class="atelier-image"><img src="${entry.image}" alt="${publicEscape(entry.imageAlt)}" fetchpriority="high" decoding="async"></div>
    ${extraImages.length ? `<div class="discovery-gallery">${extraImages.map((name,index) =>
      `<img src="${publicImage(name)}" alt="${index ? 'Crochet stitch detail' : 'Back view of The Yellow Edit'}" loading="lazy" decoding="async">`).join('')}</div>` : ''}
    </div>
    <div class="atelier-copy"><a class="backlink" href="${collectionPath}">Back to the collection</a>
    <span class="small-label">${publicLookKind[look.kind]}</span><h1 id="look-heading">${publicEscape(look.title)}</h1>
    <p>${publicEscape(look.description)}</p>${look.kind==='order' ? '<p class="detail-price">'+money(look.price)+'</p>' : ''}
    <a class="button primary" href="/#home/look/${encodeURIComponent(look.id)}">${look.kind==='order' ? 'Request this piece' : 'Enquire about this look'}</a>
    </div></section>`;
  return output(publicDocument(origin,canonical,entry,body),htmlType);
}
