import { AtelierError, bookingView, cents, clientGrantSQL, dateInput, input, paymentInput, revision } from './store.js';
import { today } from '../frontend/data.js';

const productionFlow = {
  planning:['making','cancelled'], making:['fitting','finishing','cancelled'],
  fitting:['making','finishing','cancelled'], finishing:['making','ready','cancelled'],
  ready:['finishing','cancelled'], delivered:[], cancelled:[],
};
const terminalProduction = (stage) => stage === 'delivered' || stage === 'cancelled';
const productionConflict = (message) => { throw new AtelierError(409,message); };
const productionInvalid = (message) => { throw new AtelierError(400,message); };
const productionMissing = () => { throw new AtelierError(404,'This commission record is unavailable.'); };
const moneyDue = (row) => row.total_minor-row.net_paid_minor;
const measurementLimits = {
  bust:[20,300], waist:[20,300], hip:[20,300],
  shoulderWidth:[8,100], sleeveLength:[4,125], garmentLength:[5,250],
};

function changeView(row) {
  return {
    id:row.id, quoteVersion:row.quote_version, status:row.status,
    currentScope:row.previous_scope, proposedScope:row.proposed_scope,
    currentTotalMinor:row.previous_total_minor, proposedTotalMinor:row.proposed_total_minor,
    currentDay:row.previous_day, proposedDay:row.proposed_day || row.previous_day,
    offeredAt:row.offered_at, decidedAt:row.decided_at,
  };
}

export async function commissionToday(store) {
  return store.all(`SELECT project_id AS id,enquiry_id AS enquiryId,title,status,next_action AS nextAction,
    action_day AS actionDay,due_day AS dueDay,blocker IS NOT NULL OR has_open_fitting AS blocked,
    total_minor-net_paid_minor AS balanceMinor,net_paid_minor AS paidMinor,
    EXISTS (SELECT 1 FROM commission_cancellation_resolutions WHERE project_id=c.project_id) AS fundsResolved
    FROM commission_summary c
    ORDER BY COALESCE(action_day,due_day,'9999-12-31'),title,id`);
}

async function productionRow(store,id) {
  const row = await store.first(`SELECT c.*,
    EXISTS (SELECT 1 FROM commission_cancellation_resolutions WHERE project_id=c.project_id) AS funds_resolved
    FROM commission_summary c WHERE project_id=?`,id);
  if (!row) productionMissing();
  return row;
}

export async function readProduction(store,id) {
  const row = await productionRow(store,id);
  const [measurements, fittings, costs, quality, handover, changes, settlements, booking, cancellationResolution] = await Promise.all([
    store.all('SELECT * FROM commission_measurements WHERE project_id=? ORDER BY version DESC',id),
    store.all(`SELECT f.*,EXISTS (SELECT 1 FROM commission_fitting_notes n WHERE n.supersedes=f.id) AS superseded
      FROM commission_fitting_notes f WHERE f.project_id=? ORDER BY f.rowid DESC`,id),
    store.all('SELECT * FROM commission_costs WHERE project_id=? ORDER BY rowid DESC',id),
    store.all('SELECT * FROM commission_checks WHERE project_id=? ORDER BY rowid DESC',id),
    store.first('SELECT * FROM commission_handovers WHERE project_id=?',id),
    store.all('SELECT * FROM commission_change_orders WHERE project_id=? ORDER BY rowid DESC',id),
    store.all('SELECT * FROM commission_settlements WHERE project_id=? ORDER BY rowid DESC',id),
    store.first('SELECT * FROM bookings WHERE enquiry_id=?',row.enquiry_id),
    store.first('SELECT * FROM commission_cancellation_resolutions WHERE project_id=?',id),
  ]);
  return {
    id, enquiryId:row.enquiry_id, title:row.title, client:row.name, brief:row.note,
    agreedScope:row.agreed_scope, agreedDay:row.agreed_day, dueDay:row.due_day,
    nextAction:row.next_action, actionDay:row.action_day, blocker:row.blocker,
    status:row.status, revision:row.revision, stages:productionFlow[row.status],
    qualityPassed:Boolean(row.quality_passed), hasOpenFitting:Boolean(row.has_open_fitting),
    cancellationReason:row.cancellation_reason, cancellationResolution,
    booking:booking?.status==='booked' ? bookingView(booking) : null,
    releasedBooking:booking?.status==='cancelled' ? bookingView(booking) : null,
    finances:{
      totalMinor:row.total_minor, paidMinor:row.net_paid_minor, balanceMinor:moneyDue(row),
      actualCostMinor:row.actual_cost_minor,
      contributionMinor:row.status==='delivered' ? row.total_minor-row.actual_cost_minor : null,
    },
    measurements:measurements.map(({version,unit,values_json,recorded_by,recorded_at}) =>
      ({version,unit,values:JSON.parse(values_json),recordedBy:recorded_by,recordedAt:recorded_at})),
    fittings,costs,quality,handover,changes:changes.map(changeView),settlements,
  };
}

export async function clientProduction(store,token) {
  const record = await store.clientRecord(token);
  const row = await store.first('SELECT * FROM commission_summary WHERE enquiry_id=?',record.id);
  if (!row) return null;
  const changes = await store.all('SELECT * FROM commission_change_orders WHERE project_id=? ORDER BY rowid DESC',row.project_id);
  return {
    revision:row.revision, status:row.status, agreedDay:row.agreed_day, totalMinor:row.total_minor,
    balanceMinor:moneyDue(row), changes:changes.map(changeView),
  };
}

function canonicalCommand(value) {
  if (Array.isArray(value)) return value.map(canonicalCommand);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((name) => [name,canonicalCommand(value[name])]));
  }
  return value;
}

async function productionCommand(store,id,actor,action,data,plan,grantId) {
  if (typeof data.commandId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.commandId)) {
    productionInvalid('Missing save reference. Refresh and try again.');
  }
  const commandId = data.commandId.toLowerCase();
  const expected = revision(data.revision);
  const payload = new TextEncoder().encode(JSON.stringify([action,canonicalCommand(data)]));
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',payload)),
    (byte) => byte.toString(16).padStart(2,'0')).join('');
  const findPrior = () => store.first(`SELECT operation,digest FROM commission_commands
    WHERE project_id=? AND actor=? AND command_id=?`,id,actor,commandId);
  function priorResult(prior) {
    if (prior.digest !== digest) productionConflict('This save reference was already used. Refresh and try again.');
    return {saved:true,id:prior.operation};
  }

  const prior = await findPrior();
  if (prior) return priorResult(prior);
  const row = await productionRow(store,id);
  if (row.revision !== expected) {
    const completed = await findPrior();
    if (completed) return priorResult(completed);
    productionConflict('The commission has changed. Refresh before saving.');
  }

  const operation = crypto.randomUUID();
  const at = new Date().toISOString();
  const effects = await plan(row,operation,at);
  const [saved] = await store.db.batch([
    store.query(`INSERT INTO commission_commands(project_id,actor,command_id,action,digest,operation,created_at)
      SELECT project_id,?,?,?,?,?,? FROM commission_production WHERE project_id=? AND revision=?
      ${grantId ? 'AND '+clientGrantSQL('(SELECT enquiry_id FROM projects WHERE id=commission_production.project_id)') : ''}
      ON CONFLICT(project_id,actor,command_id) DO NOTHING RETURNING operation`,
    actor,commandId,action,digest,operation,at,id,expected,...(grantId ? [grantId] : [])),
    ...effects,
    store.query(`UPDATE commission_production SET revision=revision+1,updated_at=?
      WHERE project_id=? AND EXISTS (SELECT 1 FROM commission_commands WHERE operation=?)`,at,id,operation),
  ]);
  if (saved.results.length) return {saved:true,id:operation};
  const completed = await findPrior();
  if (completed) return priorResult(completed);
  productionConflict('The commission has changed. Refresh before saving.');
}

function productionChoice(value,choices,label) {
  if (!choices.includes(value)) productionInvalid('Choose ' + label + '.');
  return value;
}

function ownerProductionPlan(store,id,actor,row,operation,at,action,data) {
  const commandExists = 'EXISTS (SELECT 1 FROM commission_commands WHERE operation=?)';
  const update = (fields,...bindings) => store.query(`UPDATE commission_production SET ${fields}
    WHERE project_id=? AND ${commandExists}`,...bindings,id,operation);
  const insert = (table,columns,...bindings) => store.query(`INSERT INTO ${table}(${columns})
    SELECT ${bindings.map(() => '?').join(',')} FROM commission_commands WHERE operation=?`,...bindings,operation);
  const recordActor = actor.slice('owner:'.length);
  const unsettled = moneyDue(row);
  if (action==='cancellation-settlement') {
    if (row.status!=='cancelled') productionConflict('Cancel the commission before settling its funds.');
    if (row.funds_resolved) productionConflict('The cancellation funds have already been settled.');
    const refund = cents(data.refund || '0','verified refund');
    const received = row.net_paid_minor;
    if (refund>received) productionConflict('The refund exceeds the amount received for this commission.');
    const reason = input(data.reason,400,'the agreed outcome for the funds');
    const effects = [];
    if (refund) {
      const payment = paymentInput(data);
      effects.push(insert('commission_settlements','id,project_id,kind,amount_minor,reference,method,recorded_by,recorded_at',
        operation,id,'refund',refund,payment.reference,payment.method,recordActor,at));
    }
    effects.push(insert('commission_cancellation_resolutions',
      'project_id,id,received_minor,refund_minor,retained_minor,settlement_id,reason,recorded_by,recorded_at',
      id,operation,received,refund,received-refund,refund ? operation : null,reason,recordActor,at));
    return effects;
  }
  if (terminalProduction(row.status)) productionConflict('This commission is closed.');

  switch (action) {
    case 'production': {
      const next = productionChoice(data.status,[row.status,...productionFlow[row.status]],'an available stage');
      const nextAction = input(data.nextAction,160,'a next action',0) || null;
      const actionDay = dateInput(data.actionDay);
      const blocker = input(data.blocker,300,'a blocker of up to 300 characters',0) || null;
      const agreedDay = dateInput(data.agreedDay);
      if ((row.agreed_day || row.has_open_change) && agreedDay !== row.agreed_day) {
        productionConflict('Use a change order to change the agreed delivery date.');
      }
      if (next !== row.status && next !== 'cancelled' && !(row.status==='ready' && next==='finishing') &&
          (blocker || row.has_open_fitting || row.has_open_change)) {
        productionConflict('Resolve the blockers, fitting notes and open change order before moving this commission forward.');
      }
      if (next === 'ready' && row.status !== 'ready' && !row.quality_passed) productionConflict('Record a passing quality check first.');
      const reason = next==='cancelled' ? input(data.cancellationReason,400,'a cancellation reason') : null;
      const preserveCheck = next === row.status || next === 'ready';
      const effects = [update('status=?,next_action=?,action_day=?,blocker=?,agreed_day=?,cancellation_reason=?,quality_passed=?',
        next,nextAction,actionDay,blocker,agreedDay,reason,preserveCheck ? row.quality_passed : 0)];
      if (next==='cancelled') {
        effects.push(store.query(`UPDATE bookings SET status='cancelled',updated=? WHERE enquiry_id=? AND day>=?
          AND status='booked' AND ${commandExists}`,at,row.enquiry_id,today(),operation));
        effects.push(store.query(`UPDATE commission_change_orders SET status='withdrawn',decided_at=?,decided_by=?
          WHERE project_id=? AND status='offered' AND ${commandExists}`,at,recordActor,id,operation));
      }
      return effects;
    }
    case 'measurements': {
      if (row.status==='ready') productionConflict('Move the commission back to finishing to change measurements.');
      const unit = productionChoice(data.unit,['cm','in'],'centimetres or inches');
      const values = data.values;
      if (!values || typeof values !== 'object' || Array.isArray(values) ||
          !Object.keys(values).length || Object.keys(values).some((name) => !Object.hasOwn(measurementLimits,name))) {
        productionInvalid('Enter at least one supported measurement.');
      }
      for (const [name,value] of Object.entries(values)) {
        const cm = unit==='in' ? value*2.54 : value;
        const [min,max] = measurementLimits[name];
        if (typeof value !== 'number' || !Number.isFinite(value) || cm<min || cm>max) productionInvalid('Check the measurement values and unit.');
      }
      return [store.query(`INSERT INTO commission_measurements(id,project_id,version,unit,values_json,recorded_by,recorded_at)
        SELECT ?,?,COALESCE((SELECT MAX(version) FROM commission_measurements WHERE project_id=?),0)+1,?,?,?,?
        FROM commission_commands WHERE operation=?`,operation,id,id,unit,JSON.stringify(values),recordActor,at,operation),
      update('quality_passed=0')];
    }
    case 'fitting-notes':
      return fittingProductionPlan(store,id,row,operation,at,data,recordActor,insert,update);
    case 'costs':
      return [insert('commission_costs','id,project_id,category,basis,amount_minor,description,recorded_by,recorded_at',operation,id,
        productionChoice(data.category,['material','labour','outsourced','delivery','other'],'a cost category'),
        productionChoice(data.basis,['estimate','actual'],'an estimate or actual cost'),
        cents(data.amount,'cost',1),input(data.description,240,'a cost description'),recordActor,at)];
    case 'quality-checks': {
      if (row.status!=='finishing') productionConflict('Move the commission to finishing to record a quality check.');
      const result = productionChoice(data.result,['pass','rework'],'a quality check result');
      if (result==='pass' && (row.blocker || row.has_open_fitting || row.has_open_change)) productionConflict('Resolve remaining blockers before passing quality.');
      return [insert('commission_checks','id,project_id,result,notes,checked_by,checked_at',operation,id,result,
        input(data.notes,500,'quality notes',result==='rework' ? 1 : 0) || null,recordActor,at),
      update('quality_passed=?',Number(result==='pass'))];
    }
    case 'handover': {
      if (row.status!=='ready' || !row.quality_passed || row.blocker || row.has_open_fitting || row.has_open_change) {
        productionConflict('Resolve blockers, pass quality and mark the commission ready before handover.');
      }
      if (unsettled!==0) productionConflict('Clear the commission balance or refund before handover.');
      const day = dateInput(data.day,true);
      if (day>today()) productionInvalid('Record the handover on or after it happens.');
      return [insert('commission_handovers','id,project_id,method,handover_day,reference,handed_over_by,handed_over_at',operation,id,
        productionChoice(data.method,['pickup','delivery'],'pickup or delivery'),day,
        input(data.reference,120,'a handover reference',0) || null,recordActor,at),
      update("status='delivered',next_action=NULL,action_day=NULL"),
      store.query(`UPDATE bookings SET status='cancelled',updated=? WHERE enquiry_id=? AND status='booked'
        AND (day>date('now','+3 hours') OR (day=date('now','+3 hours')
          AND start>=strftime('%H','now','+3 hours')*60+strftime('%M','now','+3 hours'))) AND ${commandExists}`,
        at,row.enquiry_id,operation)];
    }
    case 'change-orders': {
      if (row.status==='ready') productionConflict('Move the commission back to finishing before offering a change.');
      if (row.has_open_change) productionConflict('Resolve the open change order before offering another.');
      const scope = input(data.scope,800,'the proposed scope');
      const total = cents(data.total,'proposed total',1);
      const day = dateInput(data.day) || row.agreed_day;
      if (scope===row.agreed_scope && total===row.total_minor && (day || null)===row.agreed_day) {
        productionInvalid('Change the scope, price or delivery date.');
      }
      return [insert('commission_change_orders',
        'id,project_id,quote_version,previous_scope,proposed_scope,previous_total_minor,proposed_total_minor,previous_day,proposed_day,status,offered_at',
        operation,id,row.quote_version,row.agreed_scope,scope,row.total_minor,total,row.due_day,day,'offered',at),
      update('quality_passed=0')];
    }
    case 'settlements': {
      const kind = productionChoice(data.kind,['collection','refund'],'a collection or refund');
      const amount = cents(data.amount,'amount',1);
      const payment = paymentInput(data);
      if ((kind==='collection' && amount>unsettled) || (kind==='refund' && amount>-unsettled)) {
        productionConflict('The amount exceeds the outstanding ' + (kind==='collection' ? 'balance.' : 'refund.'));
      }
      return [insert('commission_settlements','id,project_id,kind,amount_minor,reference,method,recorded_by,recorded_at',operation,id,
        kind,amount,payment.reference,payment.method,recordActor,at)];
    }
    default: return productionMissing();
  }
}

async function fittingProductionPlan(store,id,row,operation,at,data,actor,insert,update) {
  if (row.status==='ready') productionConflict('Move the commission back to finishing to change fitting notes.');
  const day = dateInput(data.day,true);
  if (day>today()) productionInvalid('Record the fitting on or after it happens.');
  const booking = data.bookingId || null;
  if (booking && !await store.first('SELECT id FROM bookings WHERE id=? AND enquiry_id=?',booking,row.enquiry_id)) {
    productionInvalid('Choose a fitting from this commission.');
  }
  const supersedes = data.supersedes || null;
  if (supersedes && !await store.first(`SELECT f.id FROM commission_fitting_notes f WHERE f.id=? AND f.project_id=?
    AND NOT EXISTS(SELECT 1 FROM commission_fitting_notes n WHERE n.supersedes=f.id)`,supersedes,id)) {
    productionConflict('This fitting note has already changed. Refresh before correcting it.');
  }
  return [insert('commission_fitting_notes','id,project_id,booking_id,supersedes,fitting_day,issue,alteration,decision,recorded_by,recorded_at',
    operation,id,booking,supersedes,day,input(data.issue,600,'a fitting note'),input(data.alteration,600,'an alteration',0) || null,
    productionChoice(data.decision,['open','agreed','none'],'an alteration decision'),actor,at),update('quality_passed=0')];
}

export function writeProduction(store,id,owner,action,data) {
  const actor = 'owner:' + owner;
  return productionCommand(store,id,actor,action,data,
    (row,operation,at) => ownerProductionPlan(store,id,actor,row,operation,at,action,data));
}

export async function decideProductionChange(store,{id,changeId,owner,token,decision,data}) {
  const record = owner ? null : await store.clientRecord(token);
  const change = await store.first(`SELECT o.* FROM commission_change_orders o JOIN commission_summary c ON c.project_id=o.project_id
    WHERE o.id=? AND ${owner ? 'o.project_id=?' : 'c.enquiry_id=?'}`,changeId,owner ? id : record.id);
  if (!change || (!owner && change.status==='withdrawn')) productionMissing();
  const actor = owner ? 'owner:' + owner : 'client:' + record.id;
  return productionCommand(store,change.project_id,actor,decision+':'+changeId,data,async (row,operation,at) => {
    const current = await store.first('SELECT status FROM commission_change_orders WHERE id=?',changeId);
    if (current?.status!=='offered' || row.quote_version!==change.quote_version || terminalProduction(row.status)) {
      productionConflict('This offer is no longer open. Refresh to see the latest changes.');
    }
    const effects = [store.query(`UPDATE commission_change_orders SET status=?,decided_at=?,decided_by=?
      WHERE id=? AND EXISTS (SELECT 1 FROM commission_commands WHERE operation=?)`,decision,at,actor,changeId,operation)];
    if (decision==='accepted') effects.push(store.query(`UPDATE commission_production SET agreed_day=?,quality_passed=0
      WHERE project_id=? AND EXISTS (SELECT 1 FROM commission_commands WHERE operation=?)`,change.proposed_day,change.project_id,operation));
    return effects;
  },record?.client_grant_id);
}
