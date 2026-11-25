import {
  today, relativeDay, kindNames, projectsByKind, defaultHomepage, defaultLooks,
  photoOptions, appointmentTypes, slots, durations, minuteOfDay,
} from '../frontend/data.js';

export class AtelierError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const invalid = (message) => { throw new AtelierError(400, message); };
const missing = (message) => { throw new AtelierError(404, message); };
const changed = (message) => { throw new AtelierError(409, message); };
const now = () => new Date().toISOString();
const key = () => crypto.randomUUID();
const recordId = (prefix) => prefix + '-' + key().replaceAll('-','').slice(0,16).toUpperCase();
const clientKeyPattern = /^[a-f0-9]{48}$/;
const uploadPattern = /^upload-[a-f0-9]{32}$/;
const requestPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const databaseNow = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const activeLinkSQL = `revoked_at IS NULL AND expires_at>${databaseNow}`;
const enquirySources = ['website','whatsapp','instagram','referral','direct','other'];
const encodeLink = new TextEncoder();
const linkHex = (buffer) => Array.from(new Uint8Array(buffer),byte => byte.toString(16).padStart(2,'0')).join('');
const linkDigest = async (token) => linkHex(await crypto.subtle.digest('SHA-256',encodeLink.encode(token)));

export function clientGrantSQL(enquiry) {
  return `EXISTS (SELECT 1 FROM enquiry_client_links WHERE enquiry_id=${enquiry} AND id=? AND ${activeLinkSQL})`;
}

function expiryInput(value,days) {
  const day = value ? dateInput(value,true) : relativeDay(days);
  if (day < today()) invalid('Choose an expiry date today or later.');
  return day + 'T21:00:00.000Z';
}

function linkView(row) {
  if (!row.current_link_id) return null;
  return {
    id:row.current_link_id, expiresAt:row.current_link_expiry,
    status:row.current_link_revoked ? 'revoked' : row.current_link_expiry<=now() ? 'expired' : 'active',
  };
}

export function input(value, max, label, minimum = 1) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (clean.length < minimum || clean.length > max) invalid('Enter ' + label + '.');
  return clean;
}

export function dateInput(value, required = false) {
  if (!value && !required) return null;
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value)) invalid('Choose a valid date.');
  const date = new Date(value + 'T12:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== value) invalid('Choose a valid date.');
  return value;
}

export function cents(value, label, min = 0) {
  if (typeof value !== 'string' || !/^\d{1,8}(?:\.\d{1,2})?$/.test(value.trim())) invalid('Enter a valid ' + label + ' in KSh.');
  const [shillings, fraction = ''] = value.trim().split('.');
  const amount = Number(shillings) * 100 + Number(fraction.padEnd(2,'0'));
  if (amount < min || amount > 1000000000) invalid('Enter a valid ' + label + ' in KSh.');
  return amount;
}

export function revision(value) {
  if (!Number.isSafeInteger(value) || value < 0) invalid('Refresh the page and try again.');
  return value;
}

const marks = (status) => {
  if (!['booked','cancelled'].includes(status)) invalid('Choose a booking status.');
  return status;
};
const dateOf = (iso) => iso ? iso.slice(0,10) : undefined;
const clock = (minutes) => String(Math.floor(minutes / 60)).padStart(2,'0') + ':' + String(minutes % 60).padStart(2,'0');

export function bookingView(row) {
  return row && { id:row.id, enquiry:row.enquiry_id, day:row.day, time:clock(row.start), duration:row.duration };
}

function projectView(row) {
  return {
    id:row.id, enquiry:row.enquiry_id, title:row.title, kind:row.kind,
    date:row.target_day, tasks:JSON.parse(row.tasks),
  };
}

function lookView(row) {
  return {
    id:row.id, title:row.title, image:row.image, alt:row.alt, description:row.description,
    kind:row.kind, status:row.status, price:row.price === null ? null : row.price / 100,
    revision:row.revision,
  };
}

function websiteView(row, studio = false) {
  const publicFields = row ? {
    heroFirst:row.hero_first, heroSecond:row.hero_second, heroText:row.hero_text,
  } : {...defaultHomepage};
  return studio ? {
    ...publicFields, revision:row?.revision || 0, paymentInstructions:row?.payment_instructions || '',
  } : publicFields;
}

function enquiryView(row, studio) {
  const record = {
    id:row.id, kind:row.kind, name:row.name, title:row.title,
    note:row.note, date:row.target_day, look:row.look, stage:row.stage, created:dateOf(row.created),
    quote:row.quote_version ? {
      total:row.total / 100, deposit:row.deposit / 100, note:row.quote_note,
      version:row.quote_version, acceptedAt:row.accepted_at, validUntil:dateOf(row.quote_expires_at),
      expired:row.stage==='quoted' && Boolean(row.quote_expires_at && row.quote_expires_at<=now()),
      updateRequested:row.stage==='quoted' && row.quote_requested_version===row.quote_version,
    } : null,
    payment:row.deposit_ref ? {
      date:dateOf(row.deposit_date), ...(studio ? {ref:row.deposit_ref,method:row.deposit_method} : {}),
    } : null,
    balance:row.balance_ref ? {
      date:dateOf(row.balance_date), ...(studio ? {ref:row.balance_ref,method:row.balance_method} : {}),
    } : null,
  };
  return studio ? {...record,contact:row.contact,projectId:row.project_id,clientLink:linkView(row),followup:{
    source:row.followup_source, nextAction:row.next_action, dueDay:row.due_day,
    outcomeReason:row.outcome_reason, revision:row.followup_revision || 0,
  }} : record;
}

const enquirySelect = `SELECT e.*, p.id AS project_id,
  d.reference AS deposit_ref, d.created AS deposit_date, d.method AS deposit_method,
  b.reference AS balance_ref, b.created AS balance_date, b.method AS balance_method,
  f.source AS followup_source, f.next_action, f.due_day, f.outcome_reason, f.revision AS followup_revision,
  f.quote_requested_version, l.id AS current_link_id, l.expires_at AS current_link_expiry, l.revoked_at AS current_link_revoked
  FROM enquiries e LEFT JOIN projects p ON p.enquiry_id=e.id
  LEFT JOIN payments d ON d.enquiry_id=e.id AND d.kind='deposit'
  LEFT JOIN payments b ON b.enquiry_id=e.id AND b.kind='balance'
  LEFT JOIN enquiry_followups f ON f.enquiry_id=e.id
  LEFT JOIN enquiry_client_links l ON l.rowid=(SELECT rowid FROM enquiry_client_links WHERE enquiry_id=e.id ORDER BY rowid DESC LIMIT 1)`;

export class AtelierStore {
  constructor(db,clientLinkSecret) {
    this.db = db;
    this.clientLinkSecret = clientLinkSecret;
  }

  query(sql, ...bindings) {
    return this.db.prepare(sql).bind(...bindings);
  }

  first(sql, ...bindings) {
    return this.query(sql,...bindings).first();
  }

  async all(sql, ...bindings) {
    return (await this.query(sql,...bindings).all()).results;
  }

  async content(studio = false) {
    const [website, rows] = await Promise.all([
      this.first('SELECT * FROM website WHERE id=1'),
      this.all('SELECT * FROM looks ORDER BY updated,id'),
    ]);
    const looks = new Map(defaultLooks.map((look) => [look.id,look]));
    for (const row of rows) looks.set(row.id,lookView(row));
    return {website:websiteView(website,studio), looks:[...looks.values()].filter((look) => studio || look.status === 'published')};
  }

  async studio() {
    const [content, enquiries, bookings, projects] = await Promise.all([
      this.content(true),
      this.all(enquirySelect + ' ORDER BY e.updated DESC'),
      this.all("SELECT * FROM bookings WHERE status='booked' ORDER BY day,start"),
      this.all('SELECT p.*, e.kind FROM projects p LEFT JOIN enquiries e ON e.id=p.enquiry_id ORDER BY p.created DESC'),
    ]);
    return {
      ...content,
      enquiries:enquiries.map((row) => enquiryView(row,true)),
      bookings:bookings.map(bookingView),
      projects:projects.map(projectView),
    };
  }

  async enquiry(id) {
    const row = await this.first('SELECT * FROM enquiries WHERE id=?',id);
    if (!row) missing('Enquiry not found.');
    return row;
  }

  async clientRecord(token, detail = false) {
    if (!clientKeyPattern.test(token || '')) missing('This client link is unavailable.');
    const link = await this.first(`SELECT id,enquiry_id FROM enquiry_client_links WHERE token_digest=? AND ${activeLinkSQL}`,await linkDigest(token));
    if (!link) missing('This client link is unavailable.');
    const row = await this.first((detail ? enquirySelect : 'SELECT e.* FROM enquiries e') +
      ` WHERE e.id=? AND ${clientGrantSQL('e.id')}`,link.enquiry_id,link.id);
    if (!row) missing('This client link is unavailable.');
    return {...row,client_grant_id:link.id};
  }

  async issueToken(scope) {
    if (typeof this.clientLinkSecret!=='string' || !/^[a-f0-9]{64}$/.test(this.clientLinkSecret)) {
      throw new AtelierError(503,'Private links are temporarily unavailable. Try again shortly.');
    }
    const secret = await crypto.subtle.importKey('raw',encodeLink.encode(this.clientLinkSecret),
      {name:'HMAC',hash:'SHA-256'},false,['sign']);
    return linkHex(await crypto.subtle.sign('HMAC',secret,encodeLink.encode(scope))).slice(0,48);
  }

  async intakeResult(requestId) {
    const entry = await this.first(`SELECT e.id,l.id AS link_id,l.token_digest FROM enquiries e
      LEFT JOIN enquiry_client_links l ON l.enquiry_id=e.id AND l.source='intake' AND ${activeLinkSQL}
      WHERE e.request_id=?`,requestId);
    if (!entry) return null;
    const token = entry.link_id ? await this.issueToken('intake:'+requestId) : null;
    return {id:entry.id,clientKey:token && await linkDigest(token)===entry.token_digest ? token : null,linkId:entry.link_id};
  }

  async client(token) {
    const row = await this.clientRecord(token,true);
    const [booking,website] = await Promise.all([
      this.first("SELECT * FROM bookings WHERE status='booked' AND enquiry_id=?",row.id),
      row.stage === 'accepted' && row.deposit > 0 ? this.first('SELECT payment_instructions FROM website WHERE id=1') : null,
    ]);
    return {record:enquiryView(row,false),booking:bookingView(booking),paymentInstructions:website?.payment_instructions || ''};
  }

  async throttle(fingerprint) {
    if (!fingerprint) return;
    const seconds = Math.floor(Date.now()/1000);
    const bucket = fingerprint + ':' + Math.floor(seconds/600);
    const [,result] = await this.db.batch([
      this.query('DELETE FROM intake_rate WHERE expires<?',seconds),
      this.query(`INSERT INTO intake_rate(bucket,hits,expires) VALUES (?,1,?)
        ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits`,bucket,seconds+1200),
    ]);
    if (result.results[0].hits > 8) throw new AtelierError(429,'Please wait a few minutes before sending another enquiry.');
  }

  async intake(data, studio, fingerprint) {
    const requestId = input(data.requestId,36,'a request reference',36);
    if (!requestPattern.test(requestId)) invalid('Reload the form and try again.');
    const existing = await this.intakeResult(requestId);
    if (existing) return existing;
    const kind = data.kind;
    if (!Object.hasOwn(kindNames,kind)) invalid('Choose a valid enquiry type.');
    const name = input(data.name,70,'your name');
    const contact = input(data.contact,96,'a valid email address or phone number');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) && !/^[+\d\s().-]{7,24}$/.test(contact)) invalid('Enter a valid email address or phone number.');
    const title = input(data.title,84,'a short enquiry title');
    const note = input(data.note,1200,'a short brief');
    const day = dateInput(data.date);
    if (day && day < today()) invalid('Choose a date today or later.');
    const look = data.look ? input(data.look,32,'a valid look') : null;
    if (look) {
      const content = await this.content();
      const listing = content.looks.find((entry) => entry.id === look);
      if (!listing || (kind === 'order' && listing.kind !== 'order')) invalid('This look is unavailable.');
    } else if (kind === 'order' && !studio) {
      invalid('Choose a piece from the collection first.');
    }
    if (!studio) await this.throttle(fingerprint);
    const id = recordId('KAR');
    const at = now();
    const token = await this.issueToken('intake:'+requestId);
    const tokenDigest = await linkDigest(token);
    const linkId = key();
    const source = studio ? data.source || 'direct' : 'website';
    if (!enquirySources.includes(source)) invalid('Choose where the enquiry came from.');
    const [inserted] = await this.db.batch([
      this.query(`INSERT INTO enquiries(id,request_id,client_key,kind,name,contact,title,note,target_day,look,created,updated)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(request_id) DO NOTHING RETURNING id`,
      id,requestId,'retired:'+id,kind,name,contact,title,note,day,look,at,at),
      this.query(`INSERT INTO enquiry_client_links(id,enquiry_id,token_digest,source,issued_by,issued_at,expires_at)
        SELECT ?,id,?,'intake',?,?,? FROM enquiries WHERE id=?`,linkId,tokenDigest,studio || 'customer',at,expiryInput(null,180),id),
      this.query(`INSERT INTO enquiry_followups(enquiry_id,source,updated_at)
        SELECT id,?,? FROM enquiries WHERE id=?`,source,at,id),
    ]);
    return inserted.results.length ? {id,clientKey:token,linkId} : this.intakeResult(requestId);
  }

  async quote(id, data) {
    const total = cents(data.total,'total',1);
    const deposit = cents(data.deposit,'deposit');
    const note = input(data.note,600,'what the quote covers');
    const version = revision(data.version);
    const expires = expiryInput(data.validUntil,14);
    if (deposit > total) invalid('The deposit must be within the quoted total.');
    const row = await this.first(`UPDATE enquiries SET stage='quoted', total=?, deposit=?, quote_note=?, quote_expires_at=?,
      quote_version=quote_version+1, updated=? WHERE id=? AND quote_version=? AND stage IN ('new','quoted') RETURNING id`,
    total,deposit,note,expires,now(),id,version);
    if (!row) changed('The enquiry has changed. Refresh to see its current quote.');
  }

  async accept(token, data) {
    const record = await this.clientRecord(token);
    const version = revision(data.version);
    if (['accepted','confirmed'].includes(record.stage) && record.quote_version === version) return;
    const at = now();
    const row = await this.first(`UPDATE enquiries SET stage='accepted', accepted_at=?, updated=?
      WHERE id=? AND stage='quoted' AND quote_version=? AND (quote_expires_at IS NULL OR quote_expires_at>${databaseNow})
      AND ${clientGrantSQL('enquiries.id')} RETURNING id`,at,at,record.id,version,record.client_grant_id);
    if (!row) {
      const current = await this.clientRecord(token);
      if (['accepted','confirmed'].includes(current.stage) && current.quote_version===version) return;
      if (current.quote_version===version && current.quote_expires_at && current.quote_expires_at<=now()) {
        changed('This quote has expired. Ask Studio for an updated quote.');
      }
      changed('The quote has changed. Refresh and review the current quote.');
    }
  }

  async requestQuoteUpdate(token,data) {
    const record = await this.clientRecord(token);
    const version = revision(data.version);
    const row = await this.first(`INSERT INTO enquiry_followups(enquiry_id,quote_requested_version,quote_requested_at,updated_at)
      SELECT e.id,e.quote_version,?,? FROM enquiries e
      WHERE e.id=? AND e.stage='quoted' AND e.quote_version=? AND e.quote_expires_at<=${databaseNow}
        AND ${clientGrantSQL('e.id')}
      ON CONFLICT(enquiry_id) DO UPDATE SET
        quote_requested_at=CASE WHEN quote_requested_version IS excluded.quote_requested_version THEN quote_requested_at ELSE excluded.quote_requested_at END,
        revision=revision+(quote_requested_version IS NOT excluded.quote_requested_version),
        updated_at=CASE WHEN quote_requested_version IS excluded.quote_requested_version THEN updated_at ELSE excluded.updated_at END,
        quote_requested_version=excluded.quote_requested_version RETURNING enquiry_id`,
    now(),now(),record.id,version,record.client_grant_id);
    if (!row) changed('The quote has changed. Refresh to see the latest quote.');
  }

  async clientQuote(token,version) {
    const record = await this.clientRecord(token);
    const quote = await this.first(`SELECT e.title,q.version,q.total,q.deposit,q.note,q.created,q.expires_at
      FROM enquiries e JOIN quote_revisions q ON q.enquiry_id=e.id AND q.version=e.quote_version
      WHERE e.id=? AND q.version=? AND e.stage IN ('quoted','accepted','confirmed') AND ${clientGrantSQL('e.id')}`,
    record.id,version,record.client_grant_id);
    if (!quote) missing('This quote document is unavailable.');
    return {...quote,enquiryId:record.id};
  }

  async saveFollowup(id,data) {
    const expected = revision(data.revision);
    const source = data.source || null;
    if (source && !enquirySources.includes(source)) invalid('Choose where the enquiry came from.');
    const contact = input(data.nextAction,180,'a next action of up to 180 characters',0) || null;
    const dueDay = dateInput(data.dueDay);
    const reason = input(data.outcomeReason,300,'an outcome note of up to 300 characters',0) || null;
    const row = await this.first(`INSERT INTO enquiry_followups(enquiry_id,source,next_action,due_day,outcome_reason,updated_at)
      SELECT e.id,?,?,?,?,? FROM enquiries e LEFT JOIN enquiry_followups f ON f.enquiry_id=e.id
      WHERE e.id=? AND COALESCE(f.revision,0)=?
      ON CONFLICT(enquiry_id) DO UPDATE SET source=excluded.source,next_action=excluded.next_action,
      due_day=excluded.due_day,outcome_reason=excluded.outcome_reason,updated_at=excluded.updated_at,
      revision=enquiry_followups.revision+1 RETURNING revision`,source,contact,dueDay,reason,now(),id,expected);
    if (!row) {
      await this.enquiry(id);
      changed('The follow-up has changed. Refresh before saving.');
    }
    return {revision:row.revision};
  }

  async replaceClientLink(id,data,actor) {
    await this.enquiry(id);
    const command = input(data.commandId,36,'a request reference',36);
    if (!requestPattern.test(command)) invalid('Reload the form and try again.');
    const expected = data.currentLinkId || null;
    if (expected && !requestPattern.test(expected)) invalid('Refresh the enquiry and try again.');
    const expiresAt = expiryInput(data.validUntil,180);
    const token = await this.issueToken('replacement:'+id+':'+command);
    const digest = await linkDigest(token);
    const previouslyIssued = () => this.first(`SELECT id,token_digest,expires_at,${activeLinkSQL} AS active
      FROM enquiry_client_links WHERE enquiry_id=? AND command_id=?`,id,command);
    const result = (row) => {
      if (!row.active || row.token_digest!==digest || row.expires_at!==expiresAt) {
        changed('This link request has changed. Refresh before issuing another link.');
      }
      return {id:row.id,clientKey:token,expiresAt};
    };
    const previous = await previouslyIssued();
    if (previous) return result(previous);
    const linkId = key();
    const at = now();
    const [created] = await this.db.batch([
      this.query(`INSERT INTO enquiry_client_links(id,enquiry_id,token_digest,command_id,source,issued_by,issued_at,expires_at)
        SELECT ?,id,?,?,'replacement',?,?,? FROM enquiries e WHERE e.id=?
          AND (SELECT id FROM enquiry_client_links WHERE enquiry_id=e.id ORDER BY rowid DESC LIMIT 1) IS ?
        ON CONFLICT(enquiry_id,command_id) DO NOTHING RETURNING id`,linkId,digest,command,actor,at,expiresAt,id,expected),
      this.query(`UPDATE enquiry_client_links SET revoked_at=?,revoked_by=?
        WHERE enquiry_id=? AND id<>? AND revoked_at IS NULL AND EXISTS (SELECT 1 FROM enquiry_client_links WHERE id=?)`,
      at,actor,id,linkId,linkId),
    ]);
    if (created.results.length) return {id:linkId,clientKey:token,expiresAt};
    const completed = await previouslyIssued();
    if (completed) return result(completed);
    changed('The client link has changed. Refresh before issuing another link.');
  }

  async revokeClientLink(id,linkId,actor) {
    const row = await this.first(`UPDATE enquiry_client_links SET revoked_at=COALESCE(revoked_at,?),
      revoked_by=COALESCE(revoked_by,?) WHERE enquiry_id=? AND id=? RETURNING id`,now(),actor,id,linkId);
    if (!row) missing('This client link is unavailable.');
  }

  async confirm(id, data, actor) {
    const record = await this.enquiry(id);
    if (record.stage === 'confirmed') return;
    if (record.stage !== 'accepted' || record.quote_version !== revision(data.version)) changed('The client needs to accept the current quote first.');
    const at = now();
    const operation = key();
    const payment = record.deposit ? paymentInput(data) : null;
    const tasks = JSON.stringify(projectsByKind[record.kind].map((title) => ({title,done:false})));
    const startProject = this.query(`INSERT INTO projects(id,enquiry_id,title,target_day,tasks,created)
      SELECT ?,id,title,target_day,?,? FROM enquiries WHERE id=? AND confirmation_id=?`,recordId('P'),tasks,at,id,operation);
    const batch = [
      this.query(`UPDATE enquiries SET stage='confirmed', confirmation_id=?, updated=?
        WHERE id=? AND stage='accepted' AND quote_version=? RETURNING id`,operation,at,id,record.quote_version),
      startProject,
    ];
    if (payment) batch.push(this.query(`INSERT INTO payments(id,enquiry_id,kind,amount,reference,method,recorded_by,created)
      SELECT ?,id,'deposit',deposit,?,?,?,? FROM enquiries WHERE id=? AND confirmation_id=?`,
    recordId('PAY'),payment.reference,payment.method,actor,at,id,operation));
    const [result] = await this.db.batch(batch);
    if (!result.results.length) changed('The enquiry changed before it could be confirmed.');
  }

  async balance(id, data, actor) {
    const payment = paymentInput(data);
    const added = await this.first(`INSERT INTO payments(id,enquiry_id,kind,amount,reference,method,recorded_by,created)
      SELECT ?,id,'balance',total-deposit,?,?,?,? FROM enquiries
      WHERE id=? AND stage='confirmed' AND total>deposit ON CONFLICT(enquiry_id,kind) DO NOTHING RETURNING id`,
    recordId('PAY'),payment.reference,payment.method,actor,now(),id);
    if (!added) changed('There is no remaining balance to record.');
  }

  async status(id, data) {
    const next = data.stage;
    if (!['closed','new'].includes(next)) invalid('Choose a valid enquiry status.');
    const result = await this.first(`UPDATE enquiries SET stage=?,updated=? WHERE id=?
      AND ((?='closed' AND stage='new') OR (?='new' AND stage='closed')) RETURNING id`,next,now(),id,next,next);
    if (!result) changed('Only new or closed enquiries can be changed here.');
  }

  async availability(day, duration, record) {
    const durationNum = Number(duration);
    this.checkDate(day,durationNum,record);
    const rows = await this.all(`SELECT start,duration FROM bookings WHERE day=? AND status='booked' AND enquiry_id<>?`,day,record.id);
    return {busy:slots.filter((slot) => {
      const start = minuteOfDay(slot);
      return start+durationNum > 1080 || rows.some((row) => row.start<start+durationNum && start<row.start+row.duration);
    })};
  }

  checkDate(day,duration,record) {
    const type = appointmentTypes[record.kind];
    if (!type || record.stage !== 'confirmed') changed('Confirm the project before booking an appointment.');
    const limit = type.name === 'fitting' ? 30 : 90;
    if (dateInput(day,true) < relativeDay(1) || day > relativeDay(limit)) invalid('Choose a date within the booking window.');
    if (!durations.includes(duration) || (type.name === 'fitting' && duration !== 30)) invalid('Choose an available duration.');
  }

  async setBooking(record,data,studio) {
    const type = appointmentTypes[record.kind];
    if (!type || record.stage !== 'confirmed' || (!studio && type.name !== 'fitting')) changed('The studio will arrange this appointment.');
    const status = marks(data.status || 'booked');
    const authority = studio ? [] : [record.client_grant_id];
    if (status === 'cancelled') {
      const cancelled = await this.first(`UPDATE bookings SET status='cancelled',updated=? WHERE enquiry_id=? AND status='booked' AND day>=?
        ${studio ? '' : 'AND '+clientGrantSQL('bookings.enquiry_id')} RETURNING id`,now(),record.id,today(),...authority);
      if (!cancelled) changed('There is no upcoming appointment to cancel.');
      return;
    }
    const {day, time, duration} = data;
    this.checkDate(day,duration,record);
    if (!slots.includes(time) || minuteOfDay(time)+duration > 1080) invalid('Choose an available start time.');
    const row = await this.first(`INSERT INTO bookings(id,enquiry_id,day,start,duration,status,updated)
      SELECT ?,id,?,?,?,'booked',? FROM enquiries WHERE id=? AND stage='confirmed' ${studio ? '' : 'AND '+clientGrantSQL('enquiries.id')}
      ON CONFLICT(enquiry_id) DO UPDATE SET day=excluded.day,start=excluded.start,duration=excluded.duration,
      status=excluded.status,updated=excluded.updated RETURNING id`,recordId('F'),day,minuteOfDay(time),duration,now(),record.id,...authority);
    if (!row) changed('The project changed. Refresh before booking.');
  }

  async newProject(data) {
    const title = input(data.title,84,'a project name');
    const task = input(data.task,88,'the first step');
    const date = dateInput(data.date);
    const id = recordId('P');
    await this.query('INSERT INTO projects(id,title,target_day,tasks,created) VALUES (?,?,?,?,?)',
      id,title,date,JSON.stringify([{title:task,done:false}]),now()).run();
    return {id};
  }

  async step(id, data) {
    let row;
    if (typeof data.done === 'boolean') {
      if (!Number.isSafeInteger(data.index) || data.index < 0 || data.index >= 100) invalid('Choose a valid step.');
      row = await this.first(`UPDATE projects SET tasks=json_set(tasks,?,json(?))
        WHERE id=? AND json_array_length(tasks)>? RETURNING id`, '$['+data.index+'].done',JSON.stringify(data.done),id,data.index);
    } else {
      const title = input(data.title,88,'the next step');
      row = await this.first(`UPDATE projects SET tasks=json_insert(tasks,'$[#]',json(?)) WHERE id=?
        AND json_array_length(tasks)<100 RETURNING id`,JSON.stringify({title,done:false}),id);
    }
    if (!row) changed('That project step could not be updated.');
  }

  async saveWebsite(data) {
    const first = input(data.first,30,'a headline');
    const second = input(data.second,26,'a second headline line');
    const intro = input(data.intro,170,'an introduction');
    const payment = input(data.paymentInstructions,500,'payment instructions of up to 500 characters',0);
    const expected = revision(data.revision);
    const row = await this.first(`INSERT INTO website(id,hero_first,hero_second,hero_text,payment_instructions)
      VALUES (1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET hero_first=excluded.hero_first,hero_second=excluded.hero_second,
      hero_text=excluded.hero_text,payment_instructions=excluded.payment_instructions,revision=website.revision+1
      WHERE website.revision=? RETURNING id`,first,second,intro,payment,expected);
    if (!row) changed('The homepage has changed. Refresh before publishing.');
  }

  async saveLook(id, data, bucket) {
    const title = input(data.title,68,'a look name');
    const description = input(data.description,400,'a description');
    const alt = input(data.alt,150,'a brief photo description');
    const photo = input(data.image,40,'a photo');
    const kind = data.kind;
    const status = data.status;
    if (!['order','commission','archive'].includes(kind) || !['draft','published'].includes(status)) invalid('Choose a valid listing type and visibility.');
    if (!Object.hasOwn(photoOptions,photo) && (!uploadPattern.test(photo) || !await bucket?.head(photo))) invalid('Upload a photo or choose an existing one.');
    const price = kind === 'order' ? cents(data.price,'price',1) : null;
    const expected = revision(data.revision);
    if (id && !defaultLooks.some((look) => look.id===id) && !await this.first('SELECT id FROM looks WHERE id=?',id)) missing('Look not found.');
    const row = await this.first(`INSERT INTO looks(id,title,kind,image,alt,status,description,price,updated) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,kind=excluded.kind,image=excluded.image,alt=excluded.alt,status=excluded.status,
      description=excluded.description,price=excluded.price,updated=excluded.updated,revision=looks.revision+1 WHERE looks.revision=? RETURNING id`,
    id || recordId('L'),title,kind,photo,alt,status,description,price,now(),expected);
    if (!row) changed('This look has changed. Refresh before saving.');
    return {id:row.id};
  }

  async hasPublicImage(name) {
    return Boolean(await this.first("SELECT 1 FROM looks WHERE image=? AND status='published' LIMIT 1",name));
  }
}

export function paymentInput(data) {
  const method = data.method;
  if (!['mpesa','cash','bank'].includes(method)) invalid('Choose how the payment was received.');
  const reference = input(data.reference,45,'a unique payment reference',3);
  return {method,reference};
}
