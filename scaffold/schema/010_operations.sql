-- Staging-only proposal. Existing live enquiries and scopes remain the source of truth.
CREATE TABLE enquiry_followups (
  enquiry_id TEXT PRIMARY KEY REFERENCES enquiries(id),
  source TEXT CHECK (source IN ('website','whatsapp','instagram','referral','direct','other')),
  next_action TEXT,
  due_at TEXT,
  quote_expires_at TEXT,
  outcome_reason TEXT,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
);
CREATE INDEX followups_due ON enquiry_followups(due_at);
CREATE INDEX quotes_expiring ON enquiry_followups(quote_expires_at);

CREATE TABLE enquiry_client_links (
  id TEXT PRIMARY KEY NOT NULL,
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
  token_digest TEXT NOT NULL UNIQUE CHECK (length(token_digest) = 64),
  expires_at TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  revoked_at TEXT,
  issued_by TEXT NOT NULL,
  CHECK (expires_at > issued_at)
);
CREATE INDEX enquiry_links_by_target ON enquiry_client_links(enquiry_id, expires_at);

CREATE TABLE private_files (
  id TEXT PRIMARY KEY NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  media_type TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  uploaded_by TEXT NOT NULL,
  uploaded_at TEXT NOT NULL
);
CREATE TABLE enquiry_file_grants (
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
  file_id TEXT NOT NULL REFERENCES private_files(id),
  granted_at TEXT NOT NULL,
  revoked_at TEXT,
  expires_at TEXT,
  PRIMARY KEY (enquiry_id,file_id)
);

CREATE TABLE activity_log (
  id TEXT PRIMARY KEY NOT NULL,
  subject_type TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('owner','member','client','system','provider')),
  actor_id TEXT,
  created_at TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(detail_json) AND json_type(detail_json) = 'object')
);
CREATE INDEX activity_by_subject ON activity_log(subject_type,subject_id,created_at);

CREATE TABLE command_outcomes (
  scope TEXT NOT NULL,
  command_id TEXT NOT NULL,
  actor_key TEXT NOT NULL,
  request_digest TEXT NOT NULL,
  response_status INTEGER NOT NULL CHECK (response_status BETWEEN 200 AND 499),
  result_id TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (scope,actor_key,command_id)
);

CREATE TABLE message_preferences (
  enquiry_id TEXT PRIMARY KEY REFERENCES enquiries(id),
  preferred_channel TEXT CHECK (preferred_channel IN ('email','sms','whatsapp','manual')),
  transactional_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (transactional_opt_in IN (0,1)),
  updated_at TEXT NOT NULL
);
CREATE TABLE message_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  event_key TEXT NOT NULL UNIQUE,
  enquiry_id TEXT REFERENCES enquiries(id),
  template_key TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email','sms','whatsapp')),
  status TEXT NOT NULL CHECK (status IN ('queued','sending','sent','failed','cancelled')),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json) AND json_type(payload_json) = 'object'),
  next_attempt_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_until TEXT,
  provider_reference TEXT,
  last_error_code TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX message_outbox_ready ON message_outbox(status,next_attempt_at);
