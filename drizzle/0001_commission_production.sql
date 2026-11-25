CREATE TABLE commission_production (
  project_id TEXT PRIMARY KEY NOT NULL REFERENCES projects(id),
  status TEXT NOT NULL DEFAULT 'planning' CHECK (status IN ('planning','making','fitting','finishing','ready','delivered','cancelled')),
  next_action TEXT,
  action_day TEXT,
  agreed_day TEXT,
  blocker TEXT,
  cancellation_reason TEXT,
  quality_passed INTEGER NOT NULL DEFAULT 0 CHECK (quality_passed IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE commission_commands (
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  actor TEXT NOT NULL,
  command_id TEXT NOT NULL,
  action TEXT NOT NULL,
  digest TEXT NOT NULL,
  operation TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (project_id,actor,command_id)
);
--> statement-breakpoint
CREATE TABLE commission_measurements (
  id TEXT PRIMARY KEY NOT NULL REFERENCES commission_commands(operation),
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  version INTEGER NOT NULL CHECK (version > 0),
  unit TEXT NOT NULL CHECK (unit IN ('cm','in')),
  values_json TEXT NOT NULL CHECK (json_type(values_json) = 'object'),
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  UNIQUE (project_id,version)
);
--> statement-breakpoint
CREATE TABLE commission_fitting_notes (
  id TEXT PRIMARY KEY NOT NULL REFERENCES commission_commands(operation),
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  booking_id TEXT REFERENCES bookings(id),
  supersedes TEXT UNIQUE REFERENCES commission_fitting_notes(id),
  fitting_day TEXT NOT NULL,
  issue TEXT NOT NULL,
  alteration TEXT,
  decision TEXT NOT NULL CHECK (decision IN ('open','agreed','none')),
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX commission_fittings_by_project ON commission_fitting_notes(project_id,recorded_at);
--> statement-breakpoint
CREATE TABLE commission_costs (
  id TEXT PRIMARY KEY NOT NULL REFERENCES commission_commands(operation),
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  category TEXT NOT NULL CHECK (category IN ('material','labour','outsourced','delivery','other')),
  basis TEXT NOT NULL CHECK (basis IN ('estimate','actual')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  description TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX commission_costs_by_project ON commission_costs(project_id,recorded_at);
--> statement-breakpoint
CREATE TABLE commission_checks (
  id TEXT PRIMARY KEY NOT NULL REFERENCES commission_commands(operation),
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  result TEXT NOT NULL CHECK (result IN ('pass','rework')),
  notes TEXT,
  checked_by TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX commission_checks_by_project ON commission_checks(project_id,checked_at);
--> statement-breakpoint
CREATE TABLE commission_handovers (
  project_id TEXT PRIMARY KEY NOT NULL REFERENCES commission_production(project_id),
  id TEXT NOT NULL UNIQUE REFERENCES commission_commands(operation),
  method TEXT NOT NULL CHECK (method IN ('pickup','delivery')),
  handover_day TEXT NOT NULL,
  reference TEXT,
  handed_over_by TEXT NOT NULL,
  handed_over_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE commission_change_orders (
  id TEXT PRIMARY KEY NOT NULL REFERENCES commission_commands(operation),
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  quote_version INTEGER NOT NULL,
  previous_scope TEXT NOT NULL,
  proposed_scope TEXT NOT NULL,
  previous_total_minor INTEGER NOT NULL CHECK (previous_total_minor > 0),
  proposed_total_minor INTEGER NOT NULL CHECK (proposed_total_minor > 0),
  previous_day TEXT,
  proposed_day TEXT,
  status TEXT NOT NULL CHECK (status IN ('offered','accepted','declined','withdrawn')),
  offered_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX commission_one_open_change ON commission_change_orders(project_id) WHERE status='offered';
--> statement-breakpoint
CREATE INDEX commission_changes_by_project ON commission_change_orders(project_id,offered_at);
--> statement-breakpoint
CREATE TABLE commission_settlements (
  id TEXT PRIMARY KEY NOT NULL REFERENCES commission_commands(operation),
  project_id TEXT NOT NULL REFERENCES commission_production(project_id),
  kind TEXT NOT NULL CHECK (kind IN ('collection','refund')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  reference TEXT NOT NULL UNIQUE COLLATE NOCASE,
  method TEXT NOT NULL CHECK (method IN ('mpesa','cash','bank')),
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX commission_settlements_by_project ON commission_settlements(project_id,recorded_at);
--> statement-breakpoint
CREATE VIEW commission_summary AS
SELECT c.*, e.id AS enquiry_id, e.title, e.name, e.note, e.quote_note, e.quote_version,
  p.target_day, COALESCE(c.agreed_day,p.target_day) AS due_day,
  COALESCE((SELECT proposed_scope FROM commission_change_orders o WHERE o.project_id=c.project_id
    AND o.status='accepted' ORDER BY o.rowid DESC LIMIT 1),e.quote_note) AS agreed_scope,
  COALESCE((SELECT proposed_total_minor FROM commission_change_orders o WHERE o.project_id=c.project_id
    AND o.status='accepted' ORDER BY o.rowid DESC LIMIT 1),e.total) AS total_minor,
  COALESCE((SELECT SUM(amount) FROM payments WHERE enquiry_id=e.id),0)
    + COALESCE((SELECT SUM(CASE kind WHEN 'collection' THEN amount_minor ELSE -amount_minor END)
      FROM commission_settlements WHERE project_id=c.project_id),0) AS net_paid_minor,
  COALESCE((SELECT SUM(amount_minor) FROM commission_costs WHERE project_id=c.project_id AND basis='actual'),0) AS actual_cost_minor,
  EXISTS(SELECT 1 FROM commission_change_orders WHERE project_id=c.project_id AND status='offered') AS has_open_change,
  EXISTS(SELECT 1 FROM commission_fitting_notes f WHERE f.project_id=c.project_id AND f.decision='open'
    AND NOT EXISTS(SELECT 1 FROM commission_fitting_notes replacement WHERE replacement.supersedes=f.id)) AS has_open_fitting
FROM commission_production c
JOIN projects p ON p.id=c.project_id
JOIN enquiries e ON e.id=p.enquiry_id AND e.kind='commission' AND e.stage='confirmed';
--> statement-breakpoint
INSERT INTO commission_production(project_id,updated_at)
SELECT p.id,e.updated FROM projects p JOIN enquiries e ON e.id=p.enquiry_id
WHERE e.kind='commission' AND e.stage='confirmed';
--> statement-breakpoint
CREATE TRIGGER start_commission_production AFTER INSERT ON projects
WHEN EXISTS (SELECT 1 FROM enquiries WHERE id=NEW.enquiry_id AND kind='commission' AND stage='confirmed')
BEGIN
  INSERT INTO commission_production(project_id,updated_at) VALUES (NEW.id,NEW.created);
END;
--> statement-breakpoint
CREATE TRIGGER check_legacy_commission_payment BEFORE INSERT ON payments
BEGIN
  SELECT RAISE(ABORT,'commission_payment_reference') WHERE EXISTS (
    SELECT 1 FROM commission_settlements WHERE reference=NEW.reference COLLATE NOCASE
  );
  SELECT RAISE(ABORT,'commission_record_settlement') WHERE NEW.kind='balance' AND EXISTS (
    SELECT 1 FROM commission_summary c WHERE c.enquiry_id=NEW.enquiry_id
    AND (c.status IN ('delivered','cancelled') OR c.total_minor<>c.net_paid_minor+NEW.amount
      OR EXISTS (SELECT 1 FROM commission_settlements WHERE project_id=c.project_id))
  );
END;
--> statement-breakpoint
CREATE TRIGGER check_commission_payment_reference BEFORE INSERT ON commission_settlements
WHEN EXISTS (SELECT 1 FROM payments WHERE reference=NEW.reference COLLATE NOCASE)
BEGIN
  SELECT RAISE(ABORT,'commission_payment_reference');
END;
--> statement-breakpoint
CREATE TRIGGER revise_for_legacy_balance AFTER INSERT ON payments WHEN NEW.kind='balance'
BEGIN
  UPDATE commission_production SET revision=revision+1,updated_at=NEW.created
  WHERE project_id=(SELECT id FROM projects WHERE enquiry_id=NEW.enquiry_id);
END;
--> statement-breakpoint
CREATE TRIGGER terminal_commission_booking_insert BEFORE INSERT ON bookings
WHEN NEW.status='booked' AND EXISTS (
  SELECT 1 FROM commission_summary WHERE enquiry_id=NEW.enquiry_id AND status IN ('delivered','cancelled')
)
BEGIN
  SELECT RAISE(ABORT,'commission_booking_closed');
END;
--> statement-breakpoint
CREATE TRIGGER terminal_commission_booking_update BEFORE UPDATE ON bookings
WHEN NEW.status='booked' AND EXISTS (
  SELECT 1 FROM commission_summary WHERE enquiry_id=NEW.enquiry_id AND status IN ('delivered','cancelled')
)
BEGIN
  SELECT RAISE(ABORT,'commission_booking_closed');
END;
