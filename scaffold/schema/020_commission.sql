CREATE TABLE commission_production (
  project_id TEXT PRIMARY KEY REFERENCES projects(id),
  status TEXT NOT NULL CHECK (status IN ('planning','making','fitting','finishing','ready','delivered','cancelled')),
  next_action TEXT,
  action_due_at TEXT,
  maker_reference TEXT,
  work_estimate_minutes INTEGER CHECK (work_estimate_minutes >= 0),
  scope_notes TEXT,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
);
CREATE INDEX commission_next_action ON commission_production(status,action_due_at);

CREATE TABLE commission_measurements (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  version INTEGER NOT NULL CHECK (version > 0),
  unit TEXT NOT NULL CHECK (unit IN ('cm','in')),
  values_json TEXT NOT NULL CHECK (json_valid(values_json) AND json_type(values_json) = 'object'),
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  UNIQUE (project_id,version)
);

CREATE TABLE fitting_notes (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  legacy_booking_id TEXT REFERENCES bookings(id),
  notes TEXT NOT NULL,
  approval_status TEXT NOT NULL CHECK (approval_status IN ('open','agreed','superseded')),
  approved_at TEXT,
  recorded_at TEXT NOT NULL
);

CREATE TABLE commission_costs (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  category TEXT NOT NULL CHECK (category IN ('material','labour','outsourced','delivery','other')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  description TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  voided_at TEXT
);

CREATE TABLE commission_checks (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  result TEXT NOT NULL CHECK (result IN ('pass','rework')),
  notes TEXT,
  checked_by TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
CREATE TABLE commission_handovers (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL UNIQUE REFERENCES commission_production(project_id),
  method TEXT NOT NULL CHECK (method IN ('pickup','delivery')),
  reference TEXT,
  handed_over_by TEXT NOT NULL,
  handed_over_at TEXT NOT NULL
);

CREATE TABLE commission_change_orders (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  version INTEGER NOT NULL CHECK (version > 0),
  scope TEXT NOT NULL,
  total_delta_minor INTEGER NOT NULL,
  proposed_target_day TEXT,
  status TEXT NOT NULL CHECK (status IN ('draft','offered','accepted','declined','withdrawn','expired')),
  expires_at TEXT,
  accepted_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (project_id,version)
);
