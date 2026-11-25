-- Future collaboration only. The current website remains owner-only in Studio.
CREATE TABLE studio_members (
  id TEXT PRIMARY KEY NOT NULL,
  provider_subject TEXT UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('coordinator','maker','finance','collaborator')),
  state TEXT NOT NULL CHECK (state IN ('invited','active','suspended','revoked')),
  invited_by TEXT NOT NULL,
  added_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (state<>'active' OR provider_subject IS NOT NULL)
);
CREATE TABLE studio_member_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL REFERENCES studio_members(id),
  intended_account TEXT NOT NULL,
  token_digest TEXT NOT NULL UNIQUE CHECK (length(token_digest) = 64),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  cancelled_at TEXT
);
CREATE TABLE studio_project_assignments (
  member_id TEXT NOT NULL REFERENCES studio_members(id),
  project_id TEXT NOT NULL REFERENCES projects(id),
  assigned_by TEXT NOT NULL,
  assigned_at TEXT NOT NULL,
  revoked_at TEXT,
  PRIMARY KEY (member_id,project_id)
);
CREATE TABLE data_retention_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  record_scope TEXT NOT NULL CHECK (record_scope IN ('contact','measurement','payment','file','model_release','public_content')),
  record_id TEXT NOT NULL,
  review_at TEXT NOT NULL,
  decision TEXT CHECK (decision IN ('retain','anonymize','delete','legal_hold')),
  reviewed_by TEXT,
  reviewed_at TEXT,
  UNIQUE (record_scope,record_id,review_at)
);
