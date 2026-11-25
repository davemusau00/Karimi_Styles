CREATE TABLE calendar_resources (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('studio','person','room','venue','sample')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  time_zone TEXT NOT NULL DEFAULT 'Africa/Nairobi'
);
CREATE TABLE calendar_hours (
  id TEXT PRIMARY KEY NOT NULL,
  resource_id TEXT NOT NULL REFERENCES calendar_resources(id),
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_minute INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute INTEGER NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  CHECK (end_minute > start_minute),
  UNIQUE (resource_id,weekday,start_minute,end_minute)
);
CREATE TABLE calendar_appointments (
  id TEXT PRIMARY KEY NOT NULL,
  enquiry_id TEXT REFERENCES enquiries(id),
  project_id TEXT REFERENCES projects(id),
  legacy_booking_id TEXT UNIQUE REFERENCES bookings(id),
  kind TEXT NOT NULL CHECK (kind IN ('fitting','shoot','event','collaboration','block')),
  starts_utc INTEGER NOT NULL,
  ends_utc INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('requested','held','confirmed','completed','no_show','cancelled','expired')),
  hold_expires_utc INTEGER,
  note TEXT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  CHECK (ends_utc > starts_utc),
  CHECK (status <> 'held' OR hold_expires_utc IS NOT NULL)
);
CREATE INDEX appointments_by_enquiry ON calendar_appointments(enquiry_id,starts_utc);

-- Resource slots use UTC epoch seconds and already include agreed buffers.
-- Each appointment and its resource slots change in a single transaction.
CREATE TABLE calendar_resource_slots (
  id TEXT PRIMARY KEY NOT NULL,
  resource_id TEXT NOT NULL REFERENCES calendar_resources(id),
  appointment_id TEXT REFERENCES calendar_appointments(id),
  starts_utc INTEGER NOT NULL,
  ends_utc INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('held','confirmed','blocked','released')),
  hold_expires_utc INTEGER,
  CHECK (ends_utc > starts_utc),
  CHECK (status <> 'held' OR hold_expires_utc IS NOT NULL),
  CHECK (appointment_id IS NOT NULL OR status IN ('blocked','released')),
  UNIQUE (resource_id,appointment_id)
);
CREATE INDEX calendar_resource_ranges ON calendar_resource_slots(resource_id,starts_utc,ends_utc);

CREATE TRIGGER calendar_slot_conflict_insert
BEFORE INSERT ON calendar_resource_slots
WHEN NEW.status IN ('held','confirmed','blocked')
BEGIN
  SELECT RAISE(ABORT, 'resource_overlap') WHERE EXISTS (
    SELECT 1 FROM calendar_resource_slots s
    WHERE s.resource_id=NEW.resource_id AND s.id<>NEW.id
      AND (s.status IN ('confirmed','blocked') OR (s.status='held' AND s.hold_expires_utc>unixepoch()))
      AND s.starts_utc<NEW.ends_utc AND NEW.starts_utc<s.ends_utc
  );
END;

CREATE TRIGGER calendar_slot_conflict_update
BEFORE UPDATE OF resource_id,starts_utc,ends_utc,status,hold_expires_utc ON calendar_resource_slots
WHEN NEW.status IN ('held','confirmed','blocked')
BEGIN
  SELECT RAISE(ABORT, 'resource_overlap') WHERE EXISTS (
    SELECT 1 FROM calendar_resource_slots s
    WHERE s.resource_id=NEW.resource_id AND s.id<>NEW.id
      AND (s.status IN ('confirmed','blocked') OR (s.status='held' AND s.hold_expires_utc>unixepoch()))
      AND s.starts_utc<NEW.ends_utc AND NEW.starts_utc<s.ends_utc
  );
END;
