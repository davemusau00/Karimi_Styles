import { formatDay, money, showTime, today } from './data.js';

const html = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const amount = (minor) => money(minor / 100);
const displayDay = (day) => day ? formatDay(day) : 'To agree';
const projectLink = (id) => '#studio/projects/' + encodeURIComponent(id);
const stageNames = {
  planning:'Planning',making:'Making',fitting:'Fitting',finishing:'Finishing',
  ready:'Ready for handover',delivered:'Handed over',cancelled:'Cancelled',
};
const fieldNames = {
  bust:'Bust',waist:'Waist',hip:'Hip',shoulderWidth:'Shoulder width',
  sleeveLength:'Sleeve length',garmentLength:'Garment length',
};
const option = (value,label,selected) => `<option value="${html(value)}"${value===selected ? ' selected' : ''}>${html(label)}</option>`;
const inputField = (label,name,value='',attributes='') => `<label>${label}<input name="${name}" value="${html(value)}" ${attributes}></label>`;
const textField = (label,name,value='',attributes='') => `<label>${label}<textarea name="${name}" ${attributes}>${html(value)}</textarea></label>`;
const selectField = (label,name,options) => `<label>${label}<select name="${name}">${options}</select></label>`;
const section = (title,body) => `<section class="panel padded production-panel"><h2>${title}</h2>${body}</section>`;
const list = (items) => items.length ? `<ul class="production-history">${items.map((item) => '<li>'+item+'</li>').join('')}</ul>` : '';
const changeSummary = (record) => `<dl class="production-summary">
  <div><dt>Current agreement</dt><dd>${html(record.currentScope)} · ${amount(record.currentTotalMinor)} · ${displayDay(record.currentDay)}</dd></div>
  <div><dt>Proposed agreement</dt><dd>${html(record.proposedScope)} · ${amount(record.proposedTotalMinor)} · ${displayDay(record.proposedDay)}</dd></div>
</dl>`;

function commandForm(record,action,fields,label) {
  return `<form class="production-form" data-production data-path="/api/v2/studio/projects/${html(record.id)}/${html(action)}"
    data-revision="${record.revision}" data-method="${action==='production' ? 'PATCH' : 'POST'}">
    ${fields}<button class="button outline button-small" type="submit">${label}</button></form>`;
}

function fittingForm(record,fitting) {
  const booking = fitting?.booking_id ?? record.booking?.id ?? '';
  return commandForm(record,'fitting-notes',
    (fitting ? `<input type="hidden" name="supersedes" value="${html(fitting.id)}">` : '') +
    inputField('Fitting date','day',fitting?.fitting_day ?? today(),`type="date" max="${today()}" required`) +
    selectField('Appointment','bookingId',option('','Without a linked appointment',booking) +
      (booking ? option(booking,'Commission fitting',booking) : '')) +
    textField('Fit notes','issue',fitting?.issue,'maxlength="600" required') +
    textField('Requested alterations','alteration',fitting?.alteration,'maxlength="600"') +
    selectField('Decision','decision',[['none','No alteration needed'],['open','To resolve'],['agreed','Agreed']]
      .map(([value,label]) => option(value,label,fitting?.decision)).join('')),
    fitting ? 'Save correction' : 'Save fitting notes');
}

export function productionPage(record) {
  const {finances} = record;
  const resolution = record.cancellationResolution;
  const active = !['delivered','cancelled'].includes(record.status);
  const canReviseWork = active && record.status!=='ready';
  const changeOpen = record.changes.some(({status}) => status==='offered');
  const latest = record.measurements[0];
  const fittingHistory = list(record.fittings.map((fitting) => `
    <strong>${displayDay(fitting.fitting_day)}</strong> · ${fitting.superseded ? 'Superseded' : html(fitting.decision)}
    <p>${html(fitting.issue)}</p>${fitting.alteration ? '<p>'+html(fitting.alteration)+'</p>' : ''}
    ${canReviseWork && !fitting.superseded ? '<details><summary>Correct fitting notes</summary>'+fittingForm(record,fitting)+'</details>' : ''}`));
  return `<a class="backlink" href="#studio/projects">All projects</a>
    <div class="workspace-intro"><div><span class="small-label">Production</span><h1>${html(record.title)}</h1>
    <p>${html(record.client)} · ${stageNames[record.status]} · ${record.agreedDay ? 'Agreed delivery' : 'Target delivery'} ${displayDay(record.dueDay)}</p></div>
    <a class="button outline" href="${projectLink(record.id)}/checklist">Project checklist</a></div>
    <div class="workspace-grid">
    ${section('Commission brief', `<p class="brief">${html(record.brief)}</p><h3>Agreed scope</h3><p class="brief">${html(record.agreedScope)}</p>
      <p>${record.booking ? 'Fitting · '+displayDay(record.booking.day)+' · '+showTime(record.booking.time)
        : record.releasedBooking ? 'Cancelled fitting · '+displayDay(record.releasedBooking.day)+' · '+showTime(record.releasedBooking.time)
        : 'No fitting booked.'}</p>
      <a class="text-button" href="#studio/enquiries/${html(record.enquiryId)}">Open enquiry</a>`)}
    ${section('Next action', active ? commandForm(record,'production',
      inputField('Next action','nextAction',record.nextAction,'maxlength="160"') +
      inputField('Action due','actionDay',record.actionDay,'type="date"') +
      (record.agreedDay ? `<input type="hidden" name="agreedDay" value="${html(record.agreedDay)}">` : inputField('Agreed delivery date','agreedDay','','type="date"')) +
      textField('Blocker','blocker',record.blocker,'maxlength="300"') +
      selectField('Stage','status',[record.status,...record.stages].map((stage) => option(stage,stageNames[stage],record.status)).join('')) +
      '<label data-cancellation hidden>Cancellation reason<textarea name="cancellationReason" maxlength="400"></textarea></label>',
      'Save production') + (record.hasOpenFitting ? '<p class="subtle">A fitting decision is still open.</p>' : '')
      : `<p>${stageNames[record.status]}</p>${record.cancellationReason ? '<p>'+html(record.cancellationReason)+'</p>' : ''}`)}
    ${section('Measurements', `
      ${canReviseWork ? commandForm(record,'measurements',
        selectField('Unit','unit',option('cm','Centimetres',latest?.unit)+option('in','Inches',latest?.unit)) +
        '<div class="field-pair">'+Object.entries(fieldNames).map(([key,label]) =>
          inputField(label,'measurement-'+key,latest?.values[key],'type="number" min="0.01" step="any" inputmode="decimal"')).join('')+'</div>',
        'Save measurement version') : ''}
      ${canReviseWork ? '<p class="subtle">Changing units clears the measurement fields.</p>' : ''}
      ${list(record.measurements.map((entry) => `<details><summary>Version ${entry.version} · ${entry.unit} · ${html(entry.recordedAt.slice(0,10))}</summary>
        <p>Recorded by ${html(entry.recordedBy)}</p><dl class="production-summary">${Object.entries(entry.values).map(([key,value]) =>
          `<div><dt>${fieldNames[key]}</dt><dd>${html(value)} ${entry.unit}</dd></div>`).join('')}</dl></details>`)) || '<p>No measurements recorded.</p>'}`)}
    ${section('Fittings', (canReviseWork ? fittingForm(record) : '') + (fittingHistory || '<p>No fitting notes recorded.</p>'))}
    ${section('Direct costs', (active ? commandForm(record,'costs',
      selectField('Category','category',[['material','Materials'],['labour','Labour'],['outsourced','Outsourcing'],['delivery','Delivery'],['other','Other']]
        .map(([key,label]) => option(key,label)).join('')) +
      selectField('Cost basis','basis',option('estimate','Estimate')+option('actual','Actual')) +
      inputField('Cost (KSh)','amount','','inputmode="decimal" required') +
      inputField('Description','description','','maxlength="240" required'),'Record cost') : '') +
      list(record.costs.map((cost) => `${html(cost.description)} · ${html(cost.category)} · ${html(cost.basis)} · ${amount(cost.amount_minor)}`)))}
    ${section('Agreed changes', (canReviseWork && !changeOpen ? commandForm(record,'change-orders',
      textField('Proposed scope','scope',record.agreedScope,'maxlength="800" required') +
      inputField('Proposed total (KSh)','total',(finances.totalMinor/100).toFixed(2),'inputmode="decimal" required') +
      inputField('Proposed delivery date','day',record.agreedDay,'type="date"'),'Offer change to client') : '') +
      (list(record.changes.map((change) => `<strong>${html(change.status)}</strong>${changeSummary(change)}
        ${change.status==='offered' ? commandForm(record,'change-orders/'+change.id+'/withdraw','','Withdraw offer') : ''}`)) || '<p>No change orders.</p>'))}
    ${section('Payments', `<dl class="production-summary">
      <div><dt>Agreed total</dt><dd>${amount(finances.totalMinor)}</dd></div><div><dt>Net received</dt><dd>${amount(finances.paidMinor)}</dd></div>
      ${record.status!=='cancelled' ? `<div><dt>${finances.balanceMinor<0 ? 'Refund to verify' : 'Outstanding balance'}</dt><dd>${amount(Math.abs(finances.balanceMinor))}</dd></div>` : ''}
      <div><dt>Actual direct costs</dt><dd>${amount(finances.actualCostMinor)}</dd></div>
      ${finances.contributionMinor===null ? '' : '<div><dt>Contribution at handover</dt><dd>'+amount(finances.contributionMinor)+'</dd></div>'}</dl>
      ${record.status==='cancelled' ? resolution
        ? `<h3>Cancellation settled</h3><dl class="production-summary">
          <div><dt>Refund recorded</dt><dd>${amount(resolution.refund_minor)}</dd></div>
          <div><dt>Retained amount</dt><dd>${amount(resolution.retained_minor)}</dd></div>
          </dl><p>${html(resolution.reason)}</p>`
        : '<p>Record the agreed refund after verifying payment. Any remaining funds are recorded as retained.</p>' +
          commandForm(record,'cancellation-settlement',
            inputField('Verified refund (KSh)','refund','0.00',`type="number" min="0" max="${(finances.paidMinor/100).toFixed(2)}" step="0.01" required`) +
            selectField('Refund method','method',option('mpesa','M-Pesa')+option('bank','Bank')+option('cash','Cash')) +
            inputField('Refund reference (if refunded)','reference','','maxlength="45"') +
            textField('Agreed outcome','reason','','maxlength="400" required'),'Settle cancellation funds')
        : ''}
      ${active && finances.balanceMinor!==0 ? commandForm(record,'settlements',
        `<input type="hidden" name="kind" value="${finances.balanceMinor<0 ? 'refund' : 'collection'}">` +
        inputField('Verified amount (KSh)','amount',(Math.abs(finances.balanceMinor)/100).toFixed(2),'inputmode="decimal" required') +
        selectField('Method','method',option('mpesa','M-Pesa')+option('bank','Bank')+option('cash','Cash')) +
        inputField('Payment reference','reference','','maxlength="45" required'),
        finances.balanceMinor<0 ? 'Record verified refund' : 'Record verified payment') : ''}
      ${list(record.settlements.map((entry) => `${html(entry.kind)} · ${amount(entry.amount_minor)} · ${html(entry.reference)}`))}`)}
    ${section('Quality and handover', `<p>${record.qualityPassed ? 'Quality check passed.' : 'Passing quality check required.'}</p>
      ${record.status==='finishing' ? commandForm(record,'quality-checks',
        selectField('Result','result',option('pass','Passed')+option('rework','Needs rework')) +
        textField('Quality notes','notes','','maxlength="500"'),'Record quality check') : ''}
      ${list(record.quality.map((check) => `${check.result==='pass' ? 'Passed' : 'Needs rework'} · ${html(check.checked_at.slice(0,10))}
        ${check.notes ? '<p>'+html(check.notes)+'</p>' : ''}`))}
      ${record.status==='ready' && finances.balanceMinor!==0 ? '<p>Reconcile the balance before recording handover.</p>' : ''}
      ${record.status==='ready' && finances.balanceMinor===0 && record.qualityPassed ? commandForm(record,'handover',
        selectField('Method','method',option('pickup','Pickup')+option('delivery','Delivery')) +
        inputField('Handover date','day',today(),`type="date" max="${today()}" required`) +
        inputField('Handover reference','reference','','maxlength="120"'),'Record handover') : ''}
      ${record.handover ? `<p>${record.handover.method==='pickup' ? 'Picked up' : 'Delivered'} · ${displayDay(record.handover.handover_day)}
        ${record.handover.reference ? ' · '+html(record.handover.reference) : ''}</p>` : ''}`)}
    </div>`;
}

export function todayProductionRows(entries) {
  return entries.map((entry) => `<a class="item-row" href="${projectLink(entry.id)}"><span class="row-main">
    <strong>${html(entry.title)}</strong><small>${entry.blocked ? 'Blocked · ' : ''}${html(entry.nextAction || stageNames[entry.status])}
    ${entry.actionDay ? ' · Action '+displayDay(entry.actionDay) : ''}${entry.dueDay ? ' · Delivery '+displayDay(entry.dueDay) : ''}</small></span>
    ${entry.status==='cancelled' ? entry.fundsResolved ? '' : '<span>Review funds</span>'
      : entry.balanceMinor===0 ? '' : `<span class="row-end">${amount(Math.abs(entry.balanceMinor))} ${entry.balanceMinor<0 ? 'refund' : 'due'}</span>`}</a>`).join('');
}

export function clientProductionPanel(record) {
  if (!record) return '';
  const active = !['delivered','cancelled'].includes(record.status);
  return section('Your commission', `<p>${stageNames[record.status]}</p>
    ${record.agreedDay ? '<p>Agreed delivery · '+displayDay(record.agreedDay)+'</p>' : ''}
    <p>Agreed price · ${amount(record.totalMinor)}</p>
    ${active && record.balanceMinor !== 0 ? `<p>${record.balanceMinor<0 ? 'Refund due' : 'Balance due'} · ${amount(Math.abs(record.balanceMinor))}</p>` : ''}
    ${list(record.changes.map((change) => `<strong>${html(change.status)}</strong>${changeSummary(change)}
      ${change.status==='offered' ? `<div class="button-group">${['accept','decline'].map((decision) => `
        <form class="production-form" data-production data-client data-path="/api/v2/client/change-orders/${html(change.id)}/${decision}" data-revision="${record.revision}">
          <button class="button ${decision==='accept' ? 'primary' : 'outline'} button-small" type="submit">${decision==='accept' ? 'Accept change' : 'Decline change'}</button>
        </form>`).join('')}</div>` : ''}`))}`);
}

export function productionFormData(form) {
  const values = {};
  const payload = {};
  for (const [name,entry] of new FormData(form)) {
    const value = String(entry).trim();
    if (name.startsWith('measurement-')) {
      if (value) values[name.slice(12)] = Number(value);
    } else payload[name] = value;
  }
  if (Object.keys(values).length) payload.values = values;
  payload.revision = Number(form.dataset.revision);
  const signature = JSON.stringify(payload);
  if (form.dataset.signature !== signature) {
    form.dataset.signature = signature;
    form.dataset.commandId = crypto.randomUUID();
  }
  return {...payload,commandId:form.dataset.commandId};
}
