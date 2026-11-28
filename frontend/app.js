import {
  money, today, addDays, relativeDay, formatDay, showTime, defaultHomepage,
  kindNames, stages, services, photoOptions, slots, appointmentTypes, durations, collectionPath, publicLookPath,

} from './data.js';
import { clientProductionPanel, productionFormData, productionPage, todayProductionRows } from './production.js';

const state = {website:defaultHomepage,looks:[],enquiries:[],projects:[],bookings:[],studio:false,client:null,production:null,productionToday:[]};
const findEnquiry = (id) => state.enquiries.find((row) => row.id === id);
const findFitting = (id) => state.bookings.find((row) => row.enquiry === id);
const signIn = '/studio/signin';
const route = () => {
  if (location.hash) return location.hash.slice(1).split('/');
  if (location.pathname.startsWith('/studio')) return ['studio','today'];
  if (location.pathname.startsWith('/client')) return ['client',''];
  return ['',''];
};
const activeClient = () => route()[0] === 'client' ? route()[1] : null;
const enquiryURL = (id, action) => '/api/studio/enquiries/' + encodeURIComponent(id) + '/' + action;
const operationsURL = (id, action) => '/api/v2/studio/enquiries/' + encodeURIComponent(id) + '/' + action;
const issuedClientLinks = new Map();
const enquirySources = {website:'Website',whatsapp:'WhatsApp',instagram:'Instagram',referral:'Referral',direct:'Direct contact',other:'Other'};
const appointmentURL = (id, action) => activeClient() ? '/api/client/' + action : enquiryURL(id,action);
let routeRevision = 0;

async function api(path, data, token, method = data === undefined ? 'GET' : 'POST') {
  const headers = {Accept:'application/json'};
  if (token) headers['X-Client-Key'] = token;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  return readApi(await fetch(path,{headers,method,body:data === undefined ? undefined : JSON.stringify(data)}));
}

async function readApi(response) {
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'The studio could not be reached. Try again.');
    error.status = response.status;
    throw error;
  }
  return result;
}

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const attr = escape;
const asset = (name) => name.startsWith('upload-') ? '/media/' + encodeURIComponent(name) : '/assets/' + encodeURIComponent(name) + '.webp';
const link = (area, page, id) => '#' + [area, page, id].filter(Boolean).join('/');
const clientHref = (token) => '/client' + link('client',token);
const who = ['All', ...Object.values(kindNames)];
const navNames = [
  ['today', 'Today', 'grid'], ['enquiries', 'Enquiries', 'mail'], ['calendar', 'Calendar', 'calendar'],
  ['projects', 'Projects', 'layers'], ['website', 'Website', 'globe'],
];
const glyphs = {
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  up: '<path d="M6 18 18 6M8 6h10v10"/>',
  back: '<path d="M19 12H5m6 6-6-6 6-6"/>',
  grid: '<rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="14.5" y="3.5" width="6" height="6" rx="1"/><rect x="3.5" y="14.5" width="6" height="6" rx="1"/><rect x="14.5" y="14.5" width="6" height="6" rx="1"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-14 4h2m4 0h2m-8 3h2"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm9 9-9 5-9-5m18 4-9 5-9-5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 8h16M4 16h16"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${glyphs[name]}</svg>`;
const image = (name, alt, classes = '') =>
  `<img src="${asset(name)}" alt="${attr(alt)}" class="${classes}" loading="lazy" decoding="async">`;
const wordmark = (reverse = false) => `<img class="wordmark" src="${asset(reverse ? 'wordmark-reverse' : 'wordmark')}" alt="Karimi Styles">`;
const badge = (label, tone = 'neutral') => `<span class="status status-${tone}">${escape(label)}</span>`;
const stageTone = {new:'rose',quoted:'amber',accepted:'amber',confirmed:'green',closed:'neutral'};
const stageBadge = (record) => badge(stages[record.stage], stageTone[record.stage]);
const officeDate = (day) => formatDay(day, {weekday:'long', day:'numeric', month:'long'});
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const bookLabel = (type) => 'Book ' + (type === 'event' ? 'an ' : 'a ') + type;
const durationLabel = (minutes) => minutes < 60 ? minutes + ' minutes' : minutes / 60 + (minutes === 60 ? ' hour' : ' hours');
const displayBooking = (booking) => officeDate(booking.day) + ' · ' + showTime(booking.time) + ' · ' + durationLabel(booking.duration || 30);

let toastTimer;
let selectedFilter = 'All';
let selectedDay = relativeDay(1);
let galleryIndex = 0;
let activeLook = null;
let modalTrigger = null;

function notify(message) {
  notice.textContent = message;
  notice.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { notice.hidden = true; }, 4400);
}

function go(href) {
  if (location.hash === href) render();
  else location.hash = href;
}

function openModal(content, wide = false) {
  if (!dialog.open) modalTrigger = document.activeElement;
  dialog.className = wide ? 'dialog-wide' : '';
  dialog.innerHTML = `<button class="icon-button dialog-close" type="button" data-action="close" aria-label="Close">${icon('close')}</button>` + content;
  if (!dialog.open) dialog.showModal();
}

function closeModal() {
  if (dialog.open) dialog.close();
}

dialog.addEventListener('click', (event) => {
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeModal();
});
dialog.addEventListener('close', () => {
  if (modalTrigger?.isConnected) modalTrigger.focus({preventScroll:true});
  modalTrigger = null;
});

function publicHeader() {
  return `<header class="public-header">
    <a class="public-logo" href="#home" aria-label="Karimi Styles home">${wordmark()}</a>
    <nav class="public-nav" aria-label="Main navigation">
      <a href="${collectionPath}">Collection</a><a href="#home/atelier">Atelier</a>
      <a href="#home/bookings">Book Karimi</a><a href="#home/journal">Journal</a>
    </nav>
    <a class="studio-entry" href="${state.studio ? '/studio#studio/today' : signIn}">Studio ${icon('up')}</a>
    <details class="public-menu"><summary aria-label="Menu">${icon('menu')}</summary>
      <nav aria-label="Mobile navigation"><a href="${collectionPath}">Collection</a><a href="#home/atelier">Atelier</a><a href="#home/bookings">Book Karimi</a><a href="#home/journal">Journal</a></nav>
    </details>
  </header>`;
}

const lookType = { commission: 'Made to order', archive: 'Lookbook', order: 'Available to request' };

function lookCard(look) {
  return `<a class="look-card" href="${publicLookPath(look.id)}" aria-label="View ${attr(look.title)}">
    <div class="look-photo look-${attr(look.image)}">${image(look.image, look.alt || photoOptions[look.image])}</div>
    <div class="look-info"><div><div class="small-label">${lookType[look.kind]}</div><h3>${escape(look.title)}</h3></div><span class="circle-arrow">${icon('up')}</span></div>
  </a>`;
}

function renderPublic(section) {
  app.innerHTML = `<div class="public">${publicHeader()}
    <main id="main" tabindex="-1">
      <section class="hero" aria-labelledby="hero-title">
        <div class="hero-copy">
          <span class="eyebrow"><i></i> The Living Atelier</span>
          <h1 id="hero-title">${escape(state.website.heroFirst)}<br><em>${escape(state.website.heroSecond)}</em></h1>
          <p>${escape(state.website.heroText)}</p>
          <div class="hero-actions"><a class="button primary" href="#home/collection">Explore the collection ${icon('arrow')}</a>
          <button class="text-button" type="button" data-action="request" data-kind="commission">Request a custom piece</button></div>
        </div>
        <figure class="hero-image">
          <img src="${asset('hero')}" alt="Editorial portrait in a sculptural black look against flowing blue and gold fabrics" fetchpriority="high" decoding="async">
          <figcaption><span>The Black Statement</span><span>Karimi Styles</span></figcaption>
        </figure>
      </section>
      <section id="collection" class="collection page-gutter" aria-labelledby="collection-title">
        <div class="editorial-heading"><h2 id="collection-title">The collection</h2><p>Texture, colour and pieces with a point of view.</p></div>
        <div class="look-grid">${state.looks.filter((look) => look.status === 'published').map(lookCard).join('') || '<p>New looks are on the way.</p>'}</div>
      </section>
      <section id="atelier" class="atelier page-gutter" aria-labelledby="atelier-title">
        <div class="atelier-image">${image('yellow-detail', 'Crochet stitch and lace-up detail from The Yellow Edit')}</div>
        <div class="atelier-copy"><span class="small-label">Custom commissions</span><h2 id="atelier-title">Made for <em>you.</em></h2>
          <p>Bring an idea, a favourite look or an occasion. Karimi will work with you on the fit, finish and details that make it yours.</p>
          <ol class="atelier-steps"><li><strong>Share your idea</strong><span>Tell us what you’d like to wear.</span></li><li><strong>Agree the details</strong><span>Review the quote, timing and fit.</span></li><li><strong>Make it yours</strong><span>Book a fitting and prepare for handover.</span></li></ol>
          <div class="button-group"><button class="button primary" type="button" data-action="request" data-kind="commission">Start a commission ${icon('arrow')}</button>
          <button class="text-button" type="button" data-action="request" data-kind="fitting">Ask for a fitting</button></div>
        </div>
      </section>
      <section id="bookings" class="booking-section page-gutter" aria-labelledby="booking-title">
        <div><h2 id="booking-title">Book Karimi</h2><p>For fashion campaigns, creative partnerships and events.</p>
        <div class="service-links">
          <button type="button" data-action="request" data-kind="modelling">Modelling & casting ${icon('up')}</button>
          <button type="button" data-action="request" data-kind="events">Events & appearances ${icon('up')}</button>
          <button type="button" data-action="request" data-kind="collaboration">Creative collaborations ${icon('up')}</button>
        </div></div>
        <div class="booking-image">${image('portfolio', 'Black sculptural outfit with long draped panels, from the Karimi Styles editorial archive')}</div>
      </section>
      <section id="journal" class="journal page-gutter" aria-labelledby="journal-title">
        <div class="journal-image">${image('backstage', 'Five fashion looks backstage in the Embu Fashion Week editorial archive')}</div>
        <div><span class="small-label">Journal</span><h2 id="journal-title">Embu Fashion Week</h2><p>A style diary in colour, crochet and silhouette.</p><button class="text-button" type="button" data-action="journal">Read the story ${icon('arrow')}</button></div>
      </section>
    </main>
    <footer class="public-footer page-gutter"><a href="#home" aria-label="Karimi Styles home">${wordmark(true)}</a>
      <div><a href="${collectionPath}">Collection</a><a href="#home/bookings">Book Karimi</a><a href="${state.studio ? '/studio#studio/today' : signIn}">Studio ${icon('up')}</a></div>
      <p>Karimi Styles · With love, Karimi</p>
    </footer></div>`;
  if (section) requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView({block:'start'}));
}

function showLook(id, nextIndex = 0) {
  const look = state.looks.find((item) => item.id === id && item.status === 'published');
  if (!look) return;
  activeLook = id;
  galleryIndex = nextIndex;
  const photos = [look.image, ...(id === 'yellow' && look.image === 'yellow' ? ['yellow-back','yellow-detail'] : [])];
  const photo = photos[galleryIndex] || photos[0];
  const detail = kindNames[look.kind] || lookType[look.kind];
  const action = look.kind === 'order' ? 'Request this piece' : look.kind === 'commission' ? 'Request a variation' : 'Enquire about this look';
  const actionKind = look.kind === 'order' ? 'order' : 'commission';
  openModal(`<div class="look-dialog">
    <div><div class="detail-photo">${image(photo, photo === look.image ? look.alt : look.title + ' editorial photo')}</div>
    ${photos.length > 1 ? `<div class="photo-thumbs" aria-label="Look photos">${photos.map((name,i) =>
      `<button type="button" data-action="photo" data-index="${i}" class="${i === galleryIndex ? 'selected' : ''}" aria-pressed="${i === galleryIndex}" aria-label="${['Front view','Back view','Stitch detail'][i]}">${image(name,'')}</button>`).join('')}</div>` : ''}
    </div><div class="detail-copy"><span class="small-label">${escape(lookType[look.kind] || detail)}</span><h2 id="dialog-title">${escape(look.title)}</h2>
    <p>${escape(look.description)}</p>
    ${look.kind === 'order' ? `<p class="detail-price">${money(look.price)}</p>` : ''}
    <button class="button primary" type="button" data-action="request" data-kind="${actionKind}" data-id="${attr(look.id)}">${action} ${icon('arrow')}</button>
    </div>
  </div>`, true);
}

function requestForm(kind, lookId = '', internal = false) {
  if (!services[kind]) kind = 'commission';
  const look = state.looks.find((item) => item.id === lookId);
  const [heading, description] = services[kind];
  const prompt = {
    commission: 'Tell us about the piece, occasion, colours or fit.', fitting: 'Which piece is this for?',
    modelling: 'Campaign, location, usage and deliverables', events: 'Event, venue and requested role',
    collaboration: 'Concept, responsibilities and what you’d like to create', order: 'Size, colour or delivery preference',
  }[kind];
  openModal(`<div class="form-dialog"><span class="small-label">${internal ? 'Studio' : 'Karimi Styles'}</span><h2 id="dialog-title">${internal ? 'New enquiry' : heading}</h2>
    <p>${escape(look ? 'For ' + look.title + '.' : description)}</p>
    <form id="request-form" data-kind="${attr(kind)}" data-look="${attr(lookId)}" data-internal="${internal}" data-request-id="${crypto.randomUUID()}">
      ${internal ? `<label>Enquiry type<select name="kind">${Object.entries(kindNames).map(([key,name]) => `<option value="${key}">${name}</option>`).join('')}</select></label>` : ''}
      ${internal ? `<label>Source<select name="source" aria-label="Source">${sourceOptions('direct')}</select></label>` : ''}
      <div class="form-pair"><label>Name<input name="name" required maxlength="70" autocomplete="name" placeholder="Your name"></label>
        <label>Email or phone<input name="contact" required maxlength="96" placeholder="How to reach you"></label></div>
      <label>Enquiry title<input name="title" required maxlength="84" value="${look ? attr(look.title) : ''}" placeholder="e.g. A custom birthday look"></label>
      <label>Preferred date <span class="optional">optional</span><input type="date" name="date" min="${today()}"></label>
      <label>What do you have in mind?<textarea name="note" required maxlength="1200" placeholder="${attr(prompt)}"></textarea></label>
      <label class="trap" aria-hidden="true">Leave blank<input name="website" tabindex="-1" autocomplete="off"></label>
      ${internal ? '' : '<p class="form-help">Karimi will use these details to reply about your enquiry.</p>'}
      <button type="submit" class="button primary">${internal ? 'Save enquiry' : 'Send enquiry'} ${icon('arrow')}</button>
    </form></div>`);
}

function requestSuccess(record) {
  openModal(`<div class="form-dialog success"><span class="success-mark">${icon('check')}</span>
    <h2 id="dialog-title">Enquiry received</h2><p>Karimi has your brief for <strong>${escape(record.title)}</strong>.
    ${record.clientKey ? 'Keep your private link to check for a quote.' : 'Ask Studio for a current private link.'}</p>
    ${record.clientKey ? `<div class="button-group"><a class="button primary" href="${clientHref(record.clientKey)}">View your enquiry ${icon('arrow')}</a>
    <button class="text-button" type="button" data-action="copy-link" data-token="${attr(record.clientKey)}">Copy private link</button></div>` : ''}</div>`);
}

const empty = (message, action = '') => `<div class="empty"><p>${escape(message)}</p>${action}</div>`;

function studioShell(page, body) {
  const newCount = state.enquiries.filter((item) => item.stage === 'new').length;
  return `<div class="studio">
    <aside class="sidebar"><a class="studio-logo" href="#studio/today" aria-label="Studio home">${wordmark()}</a>
      <nav aria-label="Studio navigation">${navNames.map(([key,name,glyph]) => `<a class="${page === key ? 'current' : ''}" href="${link('studio',key)}" ${page === key ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${name}</span>${key === 'enquiries' && newCount ? `<small>${newCount}</small>` : ''}</a>`).join('')}</nav>
      <div class="sidebar-footer"><a href="#home">${icon('up')} <span>View website</span></a></div>
    </aside>
    <div class="studio-content"><header class="studio-header"><div class="studio-location">Karimi Studio <span>/</span> ${navNames.find(([key]) => key === page)?.[1] || 'Today'}</div>
      <a class="studio-mobile-site text-button" href="#home">Website ${icon('up')}</a>
      ${state.internalSignIn ? '<form action="/studio/signout" method="post"><button class="text-button" type="submit">Sign out</button></form>' : ''}
      <button class="button primary button-small studio-new" type="button" data-action="internal-new">${icon('plus')} <span>New enquiry</span></button>
    </header><main id="main" class="workspace" tabindex="-1">${body}</main></div>
  </div>`;
}

function projectRow(project) {
  const count = project.tasks.filter((task) => task.done).length;
  const next = project.tasks.find((task) => !task.done);
  return `<a class="item-row" href="${link('studio','projects',project.id)}">
    <span class="row-icon">${icon('layers')}</span><span class="row-main"><strong>${escape(project.title)}</strong><small>${escape(next ? next.title : 'All steps complete')}</small></span>
    <span class="row-end"><span class="mini-progress" aria-label="${count} of ${project.tasks.length} steps complete"><b style="width:${count / project.tasks.length * 100}%"></b></span><small>${count}/${project.tasks.length} done</small></span>${icon('chevron')}</a>`;
}

function enquiryRow(record) {
  return `<a class="item-row" href="${link('studio','enquiries',record.id)}">
    <span class="avatar" aria-hidden="true">${escape(record.name.split(/\s+/).slice(0,2).map((part) => part[0]).join('').toUpperCase())}</span>
    <span class="row-main"><strong>${escape(record.title)}</strong><small>${escape(record.name)} · ${kindNames[record.kind]}</small></span>
    ${stageBadge(record)} ${icon('chevron')}</a>`;
}

function bookingRow(booking) {
  const record = findEnquiry(booking.enquiry);
  return `<a class="item-row" href="${link('studio','enquiries',booking.enquiry)}">
    <span class="row-icon">${icon('calendar')}</span><span class="row-main"><strong>${escape(record?.name || 'Appointment')}</strong><small>${escape(record?.title || '') + (record ? ' · ' + capital(appointmentTypes[record.kind]?.name || 'Appointment') : '')}</small></span>
    <span class="row-end"><strong>${showTime(booking.time)}</strong><small>${formatDay(booking.day)}</small></span>${icon('chevron')}</a>`;
}

function panel(title, action, body) {
  return `<section class="panel"><div class="panel-heading"><h2>${title}</h2>${action || ''}</div>${body}</section>`;
}

function renderToday() {
  const needsAttention = state.enquiries.filter((item) => ['new','accepted'].includes(item.stage));
  const due = state.enquiries.filter((item) => item.stage === 'accepted' && item.quote?.deposit > 0);
  const followups = state.enquiries.filter(({stage,quote,followup}) => stage!=='closed' &&
    (quote?.expired || quote?.updateRequested || (followup?.dueDay && followup.dueDay<=today())));
  const upcoming = state.bookings.filter((item) => item.day >= today()).sort((a,b) => (a.day+a.time).localeCompare(b.day+b.time));
  const activeProduction = state.productionToday.filter(({status}) => !['delivered','cancelled'].includes(status));
  const outstanding = state.productionToday.filter(({status,balanceMinor,fundsResolved}) =>
    status==='cancelled' ? !fundsResolved : balanceMinor!==0);
  const active = state.projects.filter((item) => item.kind!=='commission' && item.tasks.some((task) => !task.done));
  const stats = [
    ['New enquiries', state.enquiries.filter((item) => item.stage === 'new').length, 'mail', 'enquiries'],
    ['Upcoming bookings', upcoming.length, 'calendar', 'calendar'],
    ['Active projects', active.length+activeProduction.length, 'layers', 'projects'],
  ];
  return `<div class="workspace-intro"><div><span class="small-label">${officeDate(today())}</span><h1>Today in the studio</h1><p>Pick up the next enquiry, booking or piece in progress.</p></div></div>
    <div class="studio-stats">${stats.map(([name,value,glyph,dest]) => `<a href="${link('studio',dest)}" class="stat"><span class="stat-top"><span>${name}</span>${icon(glyph)}</span><strong>${value}</strong></a>`).join('')}</div>
    <div class="workspace-grid">
      ${panel('Needs your attention', '<a class="text-button" href="#studio/enquiries">All enquiries ' + icon('arrow') + '</a>', needsAttention.slice(0,4).map(enquiryRow).join('') || empty('You’re caught up.'))}
      ${panel('Follow-ups and expired quotes','',followups.map((record) => `<a class="item-row" href="${link('studio','enquiries',record.id)}">
        <span class="row-main"><strong>${escape(record.title)}</strong><small>${record.quote?.updateRequested ? 'Client requested a revised quote'
          : record.quote?.expired ? 'Quote expired' : escape(record.followup.nextAction || 'Follow-up due')}</small></span>
        ${record.followup?.dueDay ? `<span class="row-end">${formatDay(record.followup.dueDay)}</span>` : ''}</a>`).join('') || empty('No follow-ups due.'))}
      ${panel('Coming up', '<a class="text-button" href="#studio/calendar">Calendar ' + icon('arrow') + '</a>', upcoming.slice(0,4).map(bookingRow).join('') || empty('No upcoming bookings.'))}
      ${panel('Commission production', '', todayProductionRows(activeProduction) || empty('No active commissions.'))}
      ${panel('Balances and refunds', '', todayProductionRows(outstanding) || empty('No balances or refunds to review.'))}
      ${panel('In progress', '<a class="text-button" href="#studio/projects">All projects ' + icon('arrow') + '</a>', active.slice(0,4).map(projectRow).join('') || empty('No active projects.'))}
      ${panel('Deposits to verify', '', due.map(enquiryRow).join('') || empty('No deposits to verify.'))}
    </div>`;
}

function renderEnquiries() {
  const records = state.enquiries.filter((item) => selectedFilter === 'All' || kindNames[item.kind] === selectedFilter);
  return `<div class="workspace-intro"><div><h1>Enquiries</h1><p>Custom pieces, shoots and events in one inbox.</p></div></div>
    <div class="filters" aria-label="Enquiry type">${who.map((name) => `<button type="button" data-action="filter" data-filter="${attr(name)}" aria-pressed="${name === selectedFilter}">${escape(name)}</button>`).join('')}</div>
    ${panel(selectedFilter === 'All' ? 'All enquiries' : escape(selectedFilter), badge(records.length + (records.length === 1 ? ' enquiry' : ' enquiries')), records.map(enquiryRow).join('') || empty('No enquiries in this category.'))}`;
}

function quoteBreakdown(record) {
  const quote = record.quote;
  return `<div class="money-lines">
    <div><span>Total</span><strong>${money(quote.total)}</strong></div>
    <div><span>${record.payment ? 'Deposit recorded' : 'Deposit'}</span><strong>${money(quote.deposit)}</strong></div>
    <div><span>${record.balance ? 'Balance paid' : 'Balance after deposit'}</span><strong>${money(quote.total - quote.deposit)}</strong></div>
  </div>${quote.note ? `<p class="quote-note">${escape(quote.note)}</p>` : ''}
  ${quote.validUntil ? `<p class="subtle">${quote.expired ? 'Expired' : 'Valid through'} ${formatDay(quote.validUntil)}</p>` : ''}`;
}

function sourceOptions(source) {
  return Object.entries(enquirySources).map(([key,label]) =>
    `<option value="${key}" ${source===key ? 'selected' : ''}>${label}</option>`).join('');
}

function knownClientLink(record) {
  const issued = issuedClientLinks.get(record.id);
  return record.clientLink?.status==='active' && issued?.id===record.clientLink.id ? issued.token : null;
}

function enquiryOperations(record) {
  const followup = record.followup || {};
  const client = record.clientLink;
  const token = knownClientLink(record);
  const expiry = client && new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'}).format(new Date(client.expiresAt));
  return `<section class="panel padded"><h2>Follow-up</h2>
    ${record.quote?.updateRequested ? '<p>The client asked for a revised quote.</p>' : ''}
    <form class="production-form" id="followup-form" data-id="${attr(record.id)}">
      <label>Source<select name="source" aria-label="Source"><option value="">Choose source</option>${sourceOptions(followup.source)}</select></label>
      <label>Next action<input name="nextAction" maxlength="180" value="${attr(followup.nextAction)}"></label>
      <label>Follow-up date<input type="date" name="dueDay" value="${attr(followup.dueDay)}"></label>
      <label>Outcome or close reason<textarea name="outcomeReason" aria-label="Outcome or close reason" maxlength="300">${escape(followup.outcomeReason)}</textarea></label>
      <div class="button-group"><button type="submit" class="button outline button-small">Save follow-up</button>
      <button type="button" class="text-button" data-action="copy-reminder" data-id="${attr(record.id)}">Copy reminder</button></div>
    </form>
    </section>
    <section class="panel padded"><h2>Private client link</h2>
    <p>${client ? (client.status==='active' ? 'Active until '+escape(expiry)+' (Nairobi time).' : client.status==='expired' ? 'This link has expired.' : 'This link was revoked.') : 'No client link is available.'}</p>
    ${token ? `<div class="button-group"><a class="text-button" href="${clientHref(token)}">Open client view ${icon('up')}</a>
      <button class="text-button" type="button" data-action="copy-link" data-token="${attr(token)}">Copy client link</button></div>` : ''}
    <div class="button-group"><button type="button" class="button outline button-small" data-action="replace-link" data-id="${attr(record.id)}">
      ${client?.status==='active' ? 'Replace client link' : 'Issue client link'}</button>
      ${client?.status==='active' ? `<button type="button" class="text-button" data-action="revoke-link" data-id="${attr(record.id)}">Revoke link</button>` : ''}</div>
    </section>`;
}

function renderEnquiry(id) {
  const record = findEnquiry(id);
  if (!record) return empty('This enquiry is unavailable.', '<a href="#studio/enquiries">Back to enquiries</a>');
  const fitting = findFitting(id);
  const editQuote = record.stage === 'new' || record.stage === 'quoted';
  const mainAction = record.stage === 'new' ? 'Create quote' : 'Edit quote';
  const appointment = appointmentTypes[record.kind]?.name;
  return `<a class="backlink" href="#studio/enquiries">${icon('back')} All enquiries</a>
    <div class="workspace-intro"><div><span class="small-label">${kindNames[record.kind]}</span><h1>${escape(record.title)}</h1><p>${escape(record.name)} · ${formatDay(record.created)}</p></div>${stageBadge(record)}</div>
    <div class="workspace-grid">
    <section class="panel padded"><h2>Client brief</h2><dl class="facts"><div><dt>Client</dt><dd>${escape(record.name)}</dd></div>
    <div><dt>Contact</dt><dd>${escape(record.contact)}</dd></div><div><dt>Preferred date</dt><dd>${formatDay(record.date)}</dd></div></dl>
    <p class="brief">${escape(record.note)}</p><div class="button-group">
    ${['new','closed'].includes(record.stage) ? `<button class="text-button" type="button" data-action="enquiry-status" data-id="${attr(id)}">${record.stage === 'new' ? 'Close enquiry' : 'Reopen enquiry'}</button>` : ''}
    </div></section>
    ${enquiryOperations(record)}
    <section class="panel padded"><h2>Quote & deposit</h2>
    ${record.quote ? quoteBreakdown(record) : '<p>Agree the cost, deposit and scope with the client.</p>'}
    ${record.payment ? `<p class="subtle">Deposit reference ${escape(record.payment.ref)} · ${formatDay(record.payment.date)}</p>` : ''}
    ${record.balance ? `<p class="subtle">Balance reference ${escape(record.balance.ref)} · ${formatDay(record.balance.date)}</p>` : ''}
    <div class="button-group">
      ${editQuote ? `<button type="button" class="button primary" data-action="quote" data-id="${attr(id)}">${mainAction} ${icon('arrow')}</button>` : ''}
      ${record.stage === 'accepted' ? `<button type="button" class="button primary" data-action="deposit" data-id="${attr(id)}">${record.quote.deposit > 0 ? 'Record deposit' : 'Confirm project'} ${icon('arrow')}</button>` : ''}
      ${record.stage === 'confirmed' && record.kind !== 'commission' && !record.balance && record.quote.total > record.quote.deposit ? `<button class="button outline" type="button" data-action="balance" data-id="${attr(id)}">Record balance</button>` : ''}
      ${record.projectId ? `<a class="button outline" href="${link('studio','projects',record.projectId)}">Open project ${icon('arrow')}</a>` : ''}
    </div></section>
    ${appointment ? `<section class="panel padded"><h2>${capital(appointment)}</h2>
      ${fitting ? `<p><strong>${displayBooking(fitting)}</strong></p>` : `<p>No ${appointment} has been booked.</p>`}
      ${record.stage === 'confirmed' ? `<button type="button" class="button outline" data-action="fitting" data-id="${attr(id)}">${fitting ? 'Reschedule ' + appointment : bookLabel(appointment)} ${icon('calendar')}</button>` : ''}
      ${fitting && fitting.day >= today() ? `<button class="text-button" type="button" data-action="cancel-booking" data-id="${attr(id)}">Cancel appointment</button>` : ''}
    </section>` : ''}
    </div>`;
}

function calendarPage() {
  const weekday = new Date(selectedDay + 'T12:00:00Z').getUTCDay();
  const weekStart = addDays(selectedDay, -(weekday + 6) % 7);
  const days = Array.from({length:7}, (_, index) => addDays(weekStart,index));
  const list = state.bookings.filter((item) => item.day === selectedDay).sort((a,b) => a.time.localeCompare(b.time));
  return `<div class="workspace-intro"><div><h1>Calendar</h1><p>See fittings, shoots and events in one place.</p></div></div>
    <section class="panel padded"><div class="calendar-heading"><h2>${formatDay(weekStart,{month:'long', year:'numeric'})}</h2>
      <div class="calendar-controls">
        <button class="icon-button" type="button" data-action="calendar-jump" data-step="-7" aria-label="Previous week">${icon('back')}</button>
        <button class="text-button" type="button" data-action="calendar-today">Today</button>
        <button class="icon-button" type="button" data-action="calendar-jump" data-step="7" aria-label="Next week">${icon('arrow')}</button>
      </div></div>
      <div class="calendar-strip">${days.map((date) => {
        const count = state.bookings.filter((item) => item.day === date).length;
        return `<button type="button" data-action="day" data-day="${date}" aria-pressed="${date === selectedDay}" aria-label="${officeDate(date)}${count ? ', ' + count + ' booking' + (count === 1 ? '' : 's') : ''}"><small>${formatDay(date,{weekday:'short'})}</small><strong>${date.slice(-2)}</strong><i class="${count ? 'occupied' : ''}"></i></button>`;
      }).join('')}</div>
    </section>
    <div class="workspace-stack">${panel(officeDate(selectedDay), badge('Nairobi time'), list.map(bookingRow).join('') || empty('No appointments booked for this day.'))}</div>`;
}

function projectsPage(id) {
  if (!id) return `<div class="workspace-intro"><div><h1>Projects</h1><p>Track what’s in motion and what needs to happen next.</p></div>
    <button type="button" class="button outline" data-action="new-project">${icon('plus')} New project</button></div>
    ${panel('Studio work', badge(state.projects.length + ' projects'), state.projects.map(projectRow).join('') || empty('No projects yet.'))}`;
  const project = state.projects.find((item) => item.id === id);
  if (!project) return empty('This project is unavailable.', '<a href="#studio/projects">Back to projects</a>');
  const count = project.tasks.filter((task) => task.done).length;
  const fitting = project.enquiry ? findFitting(project.enquiry) : null;
  return `<a class="backlink" href="#studio/projects">${icon('back')} All projects</a>
    <div class="workspace-intro"><div><span class="small-label">${project.enquiry ? kindNames[project.kind] : 'Editorial'}</span><h1>${escape(project.title)}</h1><p>${project.date ? 'Due ' + officeDate(project.date) : 'Delivery date to agree'}</p></div>${badge(count === project.tasks.length ? 'Complete' : 'In progress', count === project.tasks.length ? 'green' : 'amber')}</div>
    <div class="workspace-grid"><section class="panel padded"><div class="calendar-heading"><h2>Steps to finish</h2>${badge(count + '/' + project.tasks.length + ' complete')}</div>
    <div class="progress"><b style="width:${count / project.tasks.length * 100}%"></b></div>
    <ul class="checklist">${project.tasks.map((task,index) => `<li><label><input type="checkbox" data-project="${attr(id)}" data-task="${index}" ${task.done ? 'checked' : ''}><span>${escape(task.title)}</span></label></li>`).join('')}</ul>
    <button type="button" class="text-button" data-action="add-step" data-id="${attr(id)}">${icon('plus')} Add a step</button>
    ${project.kind==='commission' ? `<a class="text-button" href="${link('studio','projects',id)}">Open production ${icon('arrow')}</a>` : ''}</section>
    <section class="panel padded"><h2>Project details</h2>
    ${project.enquiry ? `<p>Client <strong>${escape(findEnquiry(project.enquiry)?.name)}</strong></p><p>${fitting ? displayBooking(fitting) : 'No appointment booked.'}</p><a class="text-button" href="${link('studio','enquiries',project.enquiry)}">Open enquiry ${icon('arrow')}</a>` : '<p>Prepare the collection for its public release.</p><a class="text-button" href="#studio/website">Open website editor ' + icon('arrow') + '</a>'}
    </section></div>`;
}

function showProjectForm() {
  openModal(`<div class="form-dialog"><h2 id="dialog-title">New project</h2>
    <form id="project-form">
      <label>Project name<input name="title" placeholder="e.g. Next collection shoot" required maxlength="84"></label>
      <label>Due date <span class="optional">optional</span><input type="date" name="date"></label>
      <label>First step<input name="task" required maxlength="88" placeholder="What should happen first?"></label>
      <button type="submit" class="button primary">Create project ${icon('arrow')}</button>
    </form></div>`);
}

function showStepForm(id) {
  if (!state.projects.some((project) => project.id === id)) return;
  openModal(`<div class="form-dialog"><h2 id="dialog-title">Add a step</h2>
    <form id="step-form" data-id="${attr(id)}">
      <label>What needs to happen?<input name="task" required maxlength="88"></label>
      <button type="submit" class="button primary">Add step ${icon('arrow')}</button>
    </form></div>`);
}

function websitePage() {
  return `<div class="workspace-intro"><div><h1>Website</h1><p>Edit your homepage and choose which looks people can see.</p></div><a class="button outline" href="#home">View website ${icon('up')}</a></div>
    <div class="editor-grid">
      <section class="panel padded home-editor"><h2>Homepage</h2><form id="home-form">
        <label>Headline<input name="first" required maxlength="30" value="${attr(state.website.heroFirst)}"></label>
        <label>Second line<input name="second" required maxlength="26" value="${attr(state.website.heroSecond)}"></label>
        <label>Introduction<textarea name="intro" required maxlength="170">${escape(state.website.heroText)}</textarea></label>
        <label>Deposit payment instructions <span class="optional">optional</span><textarea name="paymentInstructions" maxlength="500" placeholder="Your business payment instructions">${escape(state.website.paymentInstructions)}</textarea></label>
        <p class="form-help">These instructions are shown to clients who have accepted a quote with a deposit.</p>
        <button type="submit" class="button primary">Publish changes ${icon('arrow')}</button>

      </form></section>
      ${panel('Collection', '<button type="button" data-action="edit-look" class="text-button">' + icon('plus') + ' Add a look</button>',
        state.looks.map((look) => `<button type="button" data-action="edit-look" data-id="${attr(look.id)}" class="item-row editor-row">
           ${image(look.image, '', 'look-thumb')}<span class="row-main"><strong>${escape(look.title)}</strong><small>${lookType[look.kind]}</small></span>
           ${badge(look.status === 'published' ? 'Published' : 'Draft', look.status === 'published' ? 'green' : 'neutral')}${icon('chevron')}</button>`).join(''))}
    </div>`;
}

function showLookEditor(id = '') {
  const look = state.looks.find((item) => item.id === id);
  const uploaded = look?.image?.startsWith('upload-');
  openModal(`<div class="form-dialog"><h2 id="dialog-title">${look ? 'Edit look' : 'Add a look'}</h2>
    <form id="look-form" data-id="${attr(id)}">
      <label>Look name<input name="title" required maxlength="68" value="${attr(look?.title)}"></label>
      <label>Description<textarea name="description" required maxlength="400">${escape(look?.description)}</textarea></label>
      <div class="form-pair"><label>Photo<select name="image">${uploaded ? `<option value="${attr(look.image)}" selected>Current uploaded photo</option>` : ''}
      ${Object.entries(photoOptions).map(([key,name]) => `<option value="${key}" ${look?.image === key ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
      <label>How it appears<select name="kind">${Object.entries(lookType).map(([key,name]) => `<option value="${key}" ${look?.kind === key ? 'selected' : ''}>${name}</option>`).join('')}</select></label></div>
      <label>Upload a new photo <span class="optional">optional</span><input name="upload" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <label>Describe the photo<input name="alt" required maxlength="150" value="${attr(look?.alt)}" placeholder="A short description of what’s pictured"></label>
      <div class="form-pair"><label>Price (KSh)<input name="price" type="number" min="0.01" max="10000000" step="0.01" value="${attr(look?.price)}"></label>
      <label>Visibility<select name="status"><option value="draft">Draft</option><option value="published" ${look?.status === 'published' ? 'selected' : ''}>Published</option></select></label></div>
      <button type="submit" class="button primary">Save look ${icon('arrow')}</button>
    </form></div>`);
}

function showQuote(id) {
  const record = findEnquiry(id);
  if (!record || !['new','quoted'].includes(record.stage)) return;
  const quote = record.quote || {};
  openModal(`<div class="form-dialog"><span class="small-label">${escape(record.name)}</span><h2 id="dialog-title">Prepare a quote</h2><p>${escape(record.title)}</p>
    <form id="quote-form" data-id="${attr(id)}">
      <div class="form-pair"><label>Total (KES)<input type="number" name="total" min="0.01" max="10000000" step="0.01" required value="${attr(quote.total)}"></label>
      <label>Deposit (KES)<input type="number" name="deposit" min="0" max="10000000" step="0.01" required value="${attr(quote.deposit ?? 0)}"></label></div>
      <label>What’s included<textarea name="note" required maxlength="600">${escape(quote.note)}</textarea></label>
      <label>Valid through (Nairobi time)<input type="date" name="validUntil" required min="${today()}"
        value="${attr(quote.validUntil>=today() ? quote.validUntil : relativeDay(14))}"></label>
      <p class="form-help">Send the client link after preparing the quote.</p>
      <button type="submit" class="button primary">Make quote available ${icon('arrow')}</button>
    </form></div>`);
}

function showPayment(id, balance = false) {
  const record = findEnquiry(id);
  if (!record || record.stage !== (balance ? 'confirmed' : 'accepted')) return;
  const amount = balance ? record.quote.total - record.quote.deposit : record.quote.deposit;
  const heading = balance ? 'Record balance' : amount ? 'Record deposit' : 'Confirm project';
  openModal(`<div class="form-dialog"><h2 id="dialog-title">${heading}</h2>
    <p>${amount ? 'Confirm that the studio received <strong>' + money(amount) + '</strong>.' : 'The client accepted the quote and no deposit is required.'}</p>
    <form id="payment-form" data-id="${attr(id)}" data-balance="${balance}">
      ${amount ? '<label>Payment method<select name="method"><option value="mpesa">M-Pesa</option><option value="cash">Cash</option><option value="bank">Bank transfer</option></select></label><label>Transaction or receipt reference<input name="reference" required minlength="3" maxlength="45"></label>' : ''}
      <button class="button primary" type="submit">${balance ? 'Record payment' : 'Confirm project'} ${icon('arrow')}</button>
    </form></div>`);
}

let slotRevision = 0;
async function refreshSlots(form, currentTime = '') {
  const revision = ++slotRevision;
  const day = form.elements.day;
  const duration = Number(form.elements.duration?.value || form.dataset.duration);
  const area = form.querySelector('#slots');
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  if (!day.value || !day.validity.valid) {
    area.innerHTML = '<p>Choose an available date.</p>';
    return;
  }
  area.innerHTML = '<p>Checking availability…</p>';
  try {
    const query = new URLSearchParams({day:day.value, duration});
    const {busy} = await api(appointmentURL(form.dataset.id,'availability') + '?' + query,undefined,activeClient());
    if (revision !== slotRevision || !form.isConnected) return;
    area.innerHTML = slots.map((time) => {
      const taken = busy.includes(time);
      return `<label class="slot ${taken ? 'taken' : ''}"><input type="radio" name="time" value="${time}" required ${taken ? 'disabled' : ''} ${!taken && time === currentTime ? 'checked' : ''}><span>${showTime(time)} ${taken ? '<small>Unavailable</small>' : ''}</span></label>`;
    }).join('');
    button.disabled = busy.length === slots.length;
  } catch (error) {
    if (revision === slotRevision && form.isConnected) area.innerHTML = '<p>' + escape(error.message) + '</p>';
  }
}

function showFitting(id) {
  const record = findEnquiry(id);
  const type = appointmentTypes[record?.kind];
  if (!record || record.stage !== 'confirmed' || !type) return;
  const existing = findFitting(id);
  const limit = type.name === 'fitting' ? 30 : 90;
  const preferred = existing?.day || record.date;
  const date = preferred && preferred >= relativeDay(1) && preferred <= relativeDay(limit)
    ? preferred : relativeDay(1);
  const duration = existing?.duration || type.duration;
  const name = type.name;
  openModal(`<div class="form-dialog"><h2 id="dialog-title">${existing ? 'Reschedule ' + name : bookLabel(name)}</h2>
    <p>Choose a date and time. Appointments use Nairobi time.</p>
    <form id="fitting-form" data-id="${attr(id)}" data-duration="${duration}">
      <div class="${name === 'fitting' ? '' : 'form-pair'}"><label>Date<input type="date" name="day" min="${relativeDay(1)}" max="${relativeDay(limit)}" required value="${date}"></label>
      ${name === 'fitting' ? '' : `<label>Duration<select name="duration">${durations.map((minutes) => `<option value="${minutes}" ${minutes === duration ? 'selected' : ''}>${durationLabel(minutes)}</option>`).join('')}</select></label>`}</div>
      <fieldset><legend>${name === 'fitting' ? 'Available 30-minute slots' : 'Available start times'}</legend><div id="slots" class="slot-grid"><p>Checking availability…</p></div></fieldset>
      <button type="submit" class="button primary" disabled>Confirm ${name} ${icon('arrow')}</button>
    </form></div>`);
  void refreshSlots(dialog.querySelector('#fitting-form'),existing?.day === date ? existing.time : '');
}

function renderClient() {
  const {record, booking:fitting, paymentInstructions, production} = state.client;
  const id = record.id;
  const appointment = appointmentTypes[record.kind]?.name;
  const commissionClosed = ['cancelled','delivered'].includes(production?.status);
  const canBook = appointment === 'fitting' && !commissionClosed;
  const booked = !!fitting;
  const milestones = [
    ['Enquiry received', true],
    ['Quote accepted', ['accepted','confirmed'].includes(record.stage)],
    ['Project confirmed', record.stage === 'confirmed'],
    ...(appointment ? [[capital(appointment) + ' booked', booked]] : []),
  ];
  const lead = {
    new: 'Your brief is ready for Karimi to review. The quote will appear here once it’s prepared.',
    quoted: record.quote?.expired ? 'This quote has expired. You can ask Karimi for an updated quote.'
      : 'Your quote is ready to review. Accept it when you’re happy with the details.',
    accepted: record.quote?.deposit > 0 ? 'Quote accepted. Your project will be confirmed once the studio records the deposit.' : 'Quote accepted. The studio can now confirm your project.',
    confirmed: canBook && !booked ? 'Your project is confirmed. You can now book a fitting.' : 'Your project is confirmed.',
    closed: 'This enquiry is closed.',
  }[record.stage];
  app.innerHTML = `<div class="public client">${publicHeader()}<main id="main" class="client-shell" tabindex="-1">
    <span class="small-label">Your enquiry · ${escape(id)}</span><h1>${escape(record.title)}</h1>
    <p class="client-lead">${lead}</p>
    <ol class="milestones">${milestones.map(([title,done]) => `<li class="${done ? 'complete' : ''}"><span>${done ? icon('check') : ''}</span>${title}</li>`).join('')}</ol>
    <div class="workspace-grid">
    <section class="panel padded"><h2>Your brief</h2><p><strong>${escape(record.name)}</strong> · ${kindNames[record.kind]}</p><p class="brief">${escape(record.note)}</p>${record.date ? `<p>Preferred date <strong>${officeDate(record.date)}</strong></p>` : ''}</section>
    ${record.quote ? `<section class="panel padded"><h2>${production ? 'Original quote' : 'Your quote'}</h2>${quoteBreakdown(record)}
       ${paymentInstructions ? `<h3 class="payment-heading">How to pay the deposit</h3><p class="brief">${escape(paymentInstructions)}</p>` : ''}
       <div class="button-group">
       ${record.stage==='quoted' && !record.quote.expired ? `<button type="button" class="button primary" data-action="accept" data-id="${attr(id)}">Accept quote ${icon('check')}</button>` : ''}
       ${record.quote.expired ? record.quote.updateRequested ? '<p>Updated quote requested.</p>'
         : '<button type="button" class="button primary" data-action="request-quote-update">Request updated quote</button>' : ''}
       <button type="button" class="text-button" data-action="download-quote">Download quote</button></div></section>` : ''}
    ${clientProductionPanel(production)}
    ${record.stage === 'confirmed' && appointment && !commissionClosed ? `<section class="panel padded"><h2>Your ${appointment}</h2>
       <p>${fitting ? '<strong>' + displayBooking(fitting) + '</strong>' : canBook ? 'Choose a time that works for you.' : 'Your time will appear here once the studio books it.'}</p>
       ${canBook ? `<button type="button" class="button primary" data-action="fitting" data-id="${attr(id)}">${fitting ? 'Reschedule fitting' : 'Book a fitting'} ${icon('calendar')}</button>` : ''}</section>` : ''}
    </div>${state.studio ? `<a class="text-button client-demo" href="${link('studio','enquiries',record.id)}">Open in Studio ${icon('up')}</a>` : ''}
    </main></div>`;
}

function paint() {
  const [area, page, id] = route();
  document.title = area === 'studio' ? 'Karimi Studio' : 'Karimi Styles — The Living Atelier';
  if (area === 'studio') {
    const key = navNames.some(([name]) => name === page) ? page : 'today';
    const pages = {
      today:renderToday, enquiries:() => id ? renderEnquiry(id) : renderEnquiries(),
      calendar:calendarPage, projects:() => state.production ? productionPage(state.production) : projectsPage(id), website:websitePage,
    };
    app.innerHTML = studioShell(key,pages[key]());
  } else if (area === 'client') {
    renderClient();
  } else {
    renderPublic(page==='look' ? 'collection' : page);
    if (page==='look' && id) showLook(id);
  }
}

function setPageScope(area) {
  const path = area==='client' ? '/client' : area==='studio' ? '/studio' : '/';
  if (location.pathname!==path) history.replaceState(history.state,'',path+location.search+location.hash);
  let robots = document.querySelector('meta[name="robots"]');
  if (path==='/') {
    robots?.remove();
    return;
  }
  if (!robots) {
    robots = document.createElement('meta');
    robots.name = 'robots';
    document.head.append(robots);
  }
  robots.content = 'noindex,nofollow';
  document.querySelector('link[rel="canonical"]')?.remove();
}

function renderError(error, area) {
  const protectedPage = area === 'studio' && error.status === 403;
  const title = protectedPage ? 'Karimi Studio' : area === 'client' && error.status === 404 ? 'Enquiry unavailable' : 'Please try again';
  app.innerHTML = `<div class="public">${publicHeader()}<main id="main" class="client-shell" tabindex="-1"><h1>${title}</h1>
    <p class="client-lead">${escape(error.message)}</p><div class="button-group">
    ${protectedPage ? `<a class="button primary" href="${signIn}" target="_top">Sign in to Studio</a>`
      : error.status === 404 ? '' : '<button class="button primary" type="button" data-action="refresh">Try again</button>'}
    <a class="text-button" href="#home">Back to Karimi Styles</a></div></main></div>`;
}

async function render({preserveScroll = false} = {}) {
  const [area,page,id,subpage] = route();
  if (area === 'main') {
    document.getElementById('main')?.focus();
    return;
  }
  setPageScope(area);
  closeModal();
  const revision = ++routeRevision;
  const scroll = preserveScroll ? window.scrollY : 0;
  if (!app.innerHTML) app.innerHTML = '<p class="page-loading" role="status">Opening Karimi Styles…</p>';
  app.setAttribute('aria-busy','true');
  app.inert = true;
  try {
    const content = await api(area === 'studio' ? '/api/studio' : '/api/content');
    const client = area === 'client' ? await api('/api/client',undefined,page) : null;
    const production = area==='studio' && page==='projects' && subpage!=='checklist'
      && content.productionToday?.some((entry) => entry.id===id)
      ? await api('/api/v2/studio/projects/'+encodeURIComponent(id)+'/production') : null;
    if (revision !== routeRevision) return;
    Object.assign(state,{
      ...content,
      studio:area === 'studio' || content.studio,
      client,
      production,
      productionToday:content.productionToday || [],
      internalSignIn:Boolean(content.internalSignIn),
      enquiries:content.enquiries || (client ? [client.record] : []),
      bookings:content.bookings || (client?.booking ? [client.booking] : []),
      projects:content.projects || [],
    });
    paint();
  } catch (error) {
    if (revision === routeRevision) renderError(error,area);
  } finally {
    if (revision === routeRevision) {
      app.inert = false;
      app.removeAttribute('aria-busy');
      if (area !== 'home' || !page || preserveScroll) window.scrollTo(0,scroll);
      if (['studio','client'].includes(area)) document.getElementById('main')?.focus({preventScroll:true});
    }
  }
}

async function copyClientLink(token) {
  const share = location.origin + clientHref(token);
  try {
    await navigator.clipboard.writeText(share);
    notify('Client link copied.');
  } catch {
    openModal(`<div class="form-dialog"><h2 id="dialog-title">Client link</h2><p>Copy this link and send it directly to your client.</p>
      <form><label>Private link<input readonly value="${attr(share)}"></label></form></div>`);
    dialog.querySelector('input').select();
  }
}

function showClientLinkForm(id,revoke=false) {
  const record = findEnquiry(id);
  if (!record) return;
  const client = record.clientLink;
  if (revoke && client?.status!=='active') return;
  const title = revoke ? 'Revoke client link?' : client?.status==='active' ? 'Replace client link?' : 'Issue client link';
  openModal(`<div class="form-dialog"><h2 id="dialog-title">${title}</h2>
    <p>${revoke ? 'The client will lose access through this link immediately.'
      : client?.status==='active' ? 'Send the new link to the client. The current link will stop working immediately.' : 'This link opens only this enquiry.'}</p>
    <form id="${revoke ? 'revoke-link-form' : 'replace-link-form'}" data-id="${attr(id)}"
      data-link-id="${attr(client?.id)}" data-command-id="${crypto.randomUUID()}">
      ${revoke ? '' : `<label>Valid through (Nairobi time)<input name="validUntil" type="date" min="${today()}" value="${relativeDay(180)}" required></label>`}
      <button class="button primary" type="submit">${revoke ? 'Revoke link' : 'Issue new link'}</button>
    </form></div>`);
}

async function copyReminder(id) {
  const record = findEnquiry(id);
  if (!record) return;
  const token = knownClientLink(record);
  const reminder = 'Hi '+record.name+', I’m following up on your Karimi Styles enquiry about '+record.title+'.'
    +(token ? '\n\nYou can check it here: '+location.origin+clientHref(token) : '');
  try {
    await navigator.clipboard.writeText(reminder);
    notify('Reminder copied.');
  } catch {
    openModal(`<div class="form-dialog"><h2 id="dialog-title">Copy reminder</h2>
      <form><label>Reminder<textarea readonly>${escape(reminder)}</textarea></label></form></div>`);
    dialog.querySelector('textarea').select();
  }
}

async function downloadQuote(record) {
  const response = await fetch('/api/v2/client/enquiry/quotes/'+record.quote.version,{
    headers:{'X-Client-Key':activeClient()},
  });
  if (!response.ok) await readApi(response);
  const objectURL = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = objectURL;
  anchor.download = 'karimi-quote-'+record.id+'-v'+record.quote.version+'.txt';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(objectURL),1000);
}

function confirmCancellation(id) {
  const record = findEnquiry(id);
  const appointment = appointmentTypes[record?.kind]?.name;
  if (!appointment) return;
  openModal(`<div class="form-dialog"><h2 id="dialog-title">Cancel ${appointment}?</h2>
    <p>This will free the time in the calendar. You can book a new time later.</p>
    <form id="cancel-form" data-id="${attr(id)}"><button class="button primary" type="submit">Cancel ${appointment}</button></form></div>`);
}

async function runAction(control, action, message) {
  if (control.disabled) return;
  control.disabled = true;
  try {
    await action();
    await render({preserveScroll:true});
    notify(message);
  } catch (error) {
    notify(error.message);
    if (error.status === 409) await render({preserveScroll:true});
  } finally {
    control.disabled = false;
  }
}

document.addEventListener('click', (event) => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const {action, id, kind, index, filter, day, step, token} = control.dataset;
  switch (action) {
    case 'close': closeModal(); break;
    case 'photo':
      showLook(activeLook,Number(index));
      dialog.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
      break;
    case 'request': requestForm(kind,id); break;
    case 'internal-new': requestForm('commission','',true); break;
    case 'journal':
      openModal(`<div class="journal-dialog">${image('backstage','Five fashion looks backstage')}<div class="form-dialog">
      <span class="small-label">Karimi journal</span><h2 id="dialog-title">Embu Fashion Week</h2>
      <p>A style diary drawn from the Embu Fashion Week editorial archive. Crochet headpieces, draped silhouettes and saturated reds sit alongside quieter black looks.</p>
      <a class="button outline" href="#home/collection">Explore the collection ${icon('arrow')}</a></div></div>`,true);
      break;
    case 'quote': showQuote(id); break;
    case 'deposit': showPayment(id); break;
    case 'balance': showPayment(id,true); break;
    case 'fitting': showFitting(id); break;
    case 'copy-link': void copyClientLink(token); break;
    case 'copy-reminder': void copyReminder(id); break;
    case 'replace-link': showClientLinkForm(id); break;
    case 'revoke-link': showClientLinkForm(id,true); break;
    case 'cancel-booking': confirmCancellation(id); break;
    case 'enquiry-status': {
      const stage = findEnquiry(id)?.stage === 'closed' ? 'new' : 'closed';
      void runAction(control,() => api(enquiryURL(id,'status'),{stage}),stage === 'new' ? 'Enquiry reopened.' : 'Enquiry closed.');
      break;
    }
    case 'accept': {
      const record = state.client?.record;
      if (record?.stage === 'quoted' && !record.quote.expired) void runAction(control,() => api('/api/client/accept',{version:record.quote.version},activeClient()),'Quote accepted.');
      break;
    }
    case 'request-quote-update': {
      const record = state.client?.record;
      if (record?.quote?.expired) void runAction(control,() => api('/api/client/request-quote',{version:record.quote.version},activeClient()),'Updated quote requested.');
      break;
    }
    case 'download-quote': {
      const record = state.client?.record;
      if (record?.quote) void runAction(control,() => downloadQuote(record),'Quote downloaded.');
      break;
    }
    case 'filter':
      selectedFilter = filter;
      paint();
      [...document.querySelectorAll('[data-filter]')].find((element) => element.dataset.filter === filter)?.focus({preventScroll:true});
      break;
    case 'day': selectedDay = day; paint(); break;
    case 'calendar-jump': selectedDay = addDays(selectedDay,Number(step)); paint(); break;
    case 'calendar-today': selectedDay = today(); paint(); break;
    case 'edit-look': showLookEditor(id); break;
    case 'new-project': showProjectForm(); break;
    case 'add-step': showStepForm(id); break;
    case 'refresh': void render(); break;
  }
});

document.addEventListener('change', (event) => {
  const target = event.target;
  if (target.matches('[data-path$="/measurements"] select[name="unit"]')) {
    for (const field of target.form.querySelectorAll('input[name^="measurement-"]')) field.value = '';
  }
  if (target.matches('[data-production] [name="status"]')) {
    const reason = target.form.querySelector('[data-cancellation]');
    reason.hidden = target.value!=='cancelled';
    reason.querySelector('textarea').required = !reason.hidden;
  }
  if (target.matches('#fitting-form [name="day"], #fitting-form [name="duration"]')) void refreshSlots(target.form);
  if (target.matches('[data-project][data-task]')) {
    const done = target.checked;
    const index = Number(target.dataset.task);
    target.checked = !done;
    void runAction(target,() => api('/api/studio/projects/' + target.dataset.project + '/steps',{index,done}),
      done ? 'Step marked complete.' : 'Step marked as open.');
  }
});

function submitError(form, message) {
  let element = form.querySelector('.form-error');
  if (!element) {
    element = document.createElement('p');
    element.className = 'form-error';
    element.setAttribute('role','alert');
    form.querySelector('[type="submit"]').before(element);
  }
  element.textContent = message;
}

async function submitForm(form) {
  if (form.matches('[data-production]')) {
    await api(form.dataset.path,productionFormData(form),form.hasAttribute('data-client') ? activeClient() : null,
      form.dataset.method || 'POST');
    return 'Commission updated.';
  }
  const inputs = new FormData(form);
  const read = (name) => String(inputs.get(name) ?? '').trim();
  const fields = (...names) => Object.fromEntries(names.map((name) => [name,read(name)]));
  const id = form.dataset.id;
  const record = findEnquiry(id);
  if (form.id === 'request-form') {
    const data = {...fields('name','contact','title','note','date','website','source'),
      kind:read('kind') || form.dataset.kind, look:form.dataset.look, requestId:form.dataset.requestId};
    const result = await api('/api/enquiries',data);
    if (form.dataset.internal === 'true') {
      if (result.clientKey) issuedClientLinks.set(result.id,{id:result.linkId,token:result.clientKey});
      go(link('studio','enquiries',result.id));
      return 'Enquiry saved.';
    }
    requestSuccess({...data,...result});
    dialog.querySelector('.success a')?.focus();
    return null;
  }
  if (form.id === 'quote-form') {
    await api(enquiryURL(id,'quote'),{...fields('total','deposit','note','validUntil'),version:record.quote?.version || 0});
    return 'Quote ready to share.';
  }
  if (form.id === 'followup-form') {
    await api(operationsURL(id,'follow-up'),{...fields('source','nextAction','dueDay','outcomeReason'),revision:record.followup?.revision || 0},null,'PUT');
    return 'Follow-up saved.';
  }
  if (form.id === 'replace-link-form') {
    const result = await api(operationsURL(id,'client-links'),{
      ...fields('validUntil'),currentLinkId:form.dataset.linkId || null,commandId:form.dataset.commandId,
    });
    issuedClientLinks.set(id,{id:result.id,token:result.clientKey});
    return 'New client link ready to copy.';
  }
  if (form.id === 'revoke-link-form') {
    await api(operationsURL(id,'client-links/'+encodeURIComponent(form.dataset.linkId)+'/revoke'),{});
    issuedClientLinks.delete(id);
    return 'Client link revoked.';
  }
  if (form.id === 'payment-form') {
    const balance = form.dataset.balance === 'true';
    await api(enquiryURL(id,balance ? 'balance' : 'confirm'),{...fields('method','reference'),version:record.quote.version});
    return balance ? 'Balance recorded.' : 'Project confirmed.';
  }
  if (form.id === 'fitting-form' || form.id === 'cancel-form') {
    const cancel = form.id === 'cancel-form';
    const data = cancel ? {status:'cancelled'} : {...fields('day','time'),duration:Number(read('duration') || form.dataset.duration)};
    await api(appointmentURL(id,'booking'),data,activeClient());
    if (!cancel) selectedDay = data.day;
    return cancel ? 'Appointment cancelled.' : 'Appointment saved.';
  }
  if (form.id === 'home-form') {
    await api('/api/studio/website',{...fields('first','second','intro','paymentInstructions'),revision:state.website.revision});
    return 'Website updated.';
  }
  if (form.id === 'project-form') {
    const result = await api('/api/studio/projects',fields('title','date','task'));
    go(link('studio','projects',result.id));
    return 'Project created.';
  }
  if (form.id === 'step-form') {
    await api('/api/studio/projects/' + id + '/steps',{title:read('task')});
    return 'Step added.';
  }
  const file = inputs.get('upload');
  let photo = read('image');
  if (file?.size) {
    if (file.size > 8*1024*1024) throw new Error('Choose a photo under 8 MB.');
    if (form.dataset.uploadName !== file.name || form.dataset.uploadSize !== String(file.size)
      || form.dataset.uploadModified !== String(file.lastModified)) {
      const upload = await readApi(await fetch('/api/studio/media',{method:'POST',body:file}));
      form.dataset.uploadImage = upload.image;
      form.dataset.uploadName = file.name;
      form.dataset.uploadSize = file.size;
      form.dataset.uploadModified = file.lastModified;
    }
    photo = form.dataset.uploadImage;
  }
  const previous = state.looks.find((look) => look.id === id);
  await api('/api/studio/looks' + (id ? '/' + id : ''),{
    ...fields('title','description','alt','kind','status','price'),image:photo,revision:previous?.revision || 0,
  });
  return read('status') === 'published' ? 'Look published.' : 'Draft saved.';
}

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!form.matches('#request-form, #quote-form, #payment-form, #fitting-form, #cancel-form, #home-form, #look-form, #project-form, #step-form, #followup-form, #replace-link-form, #revoke-link-form, [data-production]')) return;
  event.preventDefault();
  const button = form.querySelector('[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  form.setAttribute('aria-busy','true');
  form.querySelector('.form-error')?.remove();
  const currentRoute = location.hash;
  try {
    const message = await submitForm(form);
    if (!message) return;
    if (location.hash === currentRoute) await render({preserveScroll:true});
    notify(message);
  } catch (error) {
    if (form.isConnected) {
      submitError(form,error.message);
      if (form.id === 'fitting-form' && error.status === 409) await refreshSlots(form);
    } else {
      notify(error.message);
    }
  } finally {
    button.disabled = false;
    form.removeAttribute('aria-busy');
  }
});

window.addEventListener('hashchange',() => { void render(); });
void render();
