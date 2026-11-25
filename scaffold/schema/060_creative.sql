CREATE TABLE creative_jobs (
  project_id TEXT PRIMARY KEY REFERENCES projects(id),
  kind TEXT NOT NULL CHECK (kind IN ('modelling','appearance','event_production','collaboration')),
  location TEXT,
  contact_person TEXT,
  role_notes TEXT,
  scope TEXT,
  usage_notes TEXT,
  travel_minutes INTEGER NOT NULL DEFAULT 0 CHECK (travel_minutes >= 0),
  agreement_file_id TEXT REFERENCES private_files(id),
  agreement_status TEXT NOT NULL CHECK (agreement_status IN ('draft','sent','signed','expired')),
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
);
CREATE TABLE creative_usage_terms (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES creative_jobs(project_id),
  media_scope TEXT NOT NULL,
  territory TEXT NOT NULL,
  starts_at TEXT,
  ends_at TEXT,
  exclusive INTEGER NOT NULL DEFAULT 0 CHECK (exclusive IN (0,1)),
  accepted_at TEXT,
  created_at TEXT NOT NULL,
  CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX creative_usage_end ON creative_usage_terms(ends_at);
CREATE TABLE creative_call_sheets (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES creative_jobs(project_id),
  version INTEGER NOT NULL CHECK (version > 0),
  call_utc TEXT NOT NULL,
  location TEXT NOT NULL,
  details_json TEXT NOT NULL CHECK (json_valid(details_json)),
  approved_at TEXT,
  UNIQUE (project_id,version)
);
CREATE TABLE creative_deliverables (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES creative_jobs(project_id),
  title TEXT NOT NULL,
  file_id TEXT REFERENCES private_files(id),
  due_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('draft','submitted','changes_requested','approved','withdrawn')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  approved_at TEXT
);

CREATE TABLE studio_events (
  id TEXT PRIMARY KEY NOT NULL,
  editorial_entry_id TEXT REFERENCES editorial_entries(id),
  project_id TEXT REFERENCES projects(id),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  venue TEXT NOT NULL,
  starts_utc TEXT NOT NULL,
  ends_utc TEXT NOT NULL,
  registration_deadline TEXT,
  capacity INTEGER NOT NULL CHECK (capacity >= 0),
  waitlist_open INTEGER NOT NULL DEFAULT 0 CHECK (waitlist_open IN (0,1)),
  status TEXT NOT NULL CHECK (status IN ('draft','published','closed','cancelled')),
  CHECK (ends_utc > starts_utc)
);
CREATE TABLE event_rsvps (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES studio_events(id),
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  contact_key TEXT NOT NULL,
  client_token_digest TEXT NOT NULL UNIQUE CHECK (length(client_token_digest) = 64),
  seats INTEGER NOT NULL CHECK (seats > 0),
  status TEXT NOT NULL CHECK (status IN ('confirmed','waitlisted','attended','no_show','cancelled')),
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX event_active_rsvp_by_contact ON event_rsvps(event_id,contact_key) WHERE status<>'cancelled';
CREATE INDEX event_rsvp_state ON event_rsvps(event_id,status,created_at);

-- Confirmed seats remain counted after check-in. Event services verify the
-- registration deadline and event status before committing either transition.
CREATE TRIGGER event_rsvp_capacity_insert
BEFORE INSERT ON event_rsvps WHEN NEW.status IN ('confirmed','attended','no_show')
BEGIN
  SELECT RAISE(ABORT,'event_capacity_full') WHERE NEW.seats + COALESCE((SELECT SUM(seats)
    FROM event_rsvps WHERE event_id=NEW.event_id AND status IN ('confirmed','attended','no_show')),0)
    > (SELECT capacity FROM studio_events WHERE id=NEW.event_id);
END;
CREATE TRIGGER event_rsvp_capacity_update
BEFORE UPDATE OF event_id,seats,status ON event_rsvps WHEN NEW.status IN ('confirmed','attended','no_show')
BEGIN
  SELECT RAISE(ABORT,'event_capacity_full') WHERE NEW.seats + COALESCE((SELECT SUM(seats)
    FROM event_rsvps WHERE event_id=NEW.event_id AND id<>NEW.id AND status IN ('confirmed','attended','no_show')),0)
    > (SELECT capacity FROM studio_events WHERE id=NEW.event_id);
END;
CREATE TRIGGER event_capacity_update
BEFORE UPDATE OF capacity ON studio_events WHEN NEW.capacity<OLD.capacity
BEGIN
  SELECT RAISE(ABORT,'event_capacity_full') WHERE NEW.capacity < COALESCE((SELECT SUM(seats)
    FROM event_rsvps WHERE event_id=NEW.id AND status IN ('confirmed','attended','no_show')),0);
END;

CREATE TABLE event_run_of_show (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES studio_events(id),
  starts_utc TEXT NOT NULL,
  title TEXT NOT NULL,
  assigned_to TEXT,
  notes TEXT
);
