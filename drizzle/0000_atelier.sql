CREATE TABLE website (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  hero_first TEXT NOT NULL,
  hero_second TEXT NOT NULL,
  hero_text TEXT NOT NULL,
  payment_instructions TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE looks (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('archive', 'commission', 'order')),
  image TEXT NOT NULL,
  alt TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
  description TEXT NOT NULL,
  price INTEGER,
  updated TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  CHECK ((kind = 'order' AND price IS NOT NULL AND price > 0) OR (kind <> 'order' AND price IS NULL))
);
--> statement-breakpoint
CREATE TABLE enquiries (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  client_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('commission','fitting','modelling','events','collaboration','order')),
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  title TEXT NOT NULL,
  note TEXT NOT NULL,
  target_day TEXT,
  look TEXT,
  stage TEXT NOT NULL DEFAULT 'new' CHECK (stage IN ('new','quoted','accepted','confirmed','closed')),
  quote_version INTEGER NOT NULL DEFAULT 0,
  total INTEGER,
  deposit INTEGER,
  quote_note TEXT,
  accepted_at TEXT,
  confirmation_id TEXT,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  CHECK ((total IS NULL AND deposit IS NULL) OR (total > 0 AND deposit BETWEEN 0 AND total))
);
--> statement-breakpoint
CREATE INDEX enquiries_updated ON enquiries(updated DESC);
--> statement-breakpoint
CREATE TABLE quote_revisions (
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
  version INTEGER NOT NULL,
  total INTEGER NOT NULL,
  deposit INTEGER NOT NULL,
  note TEXT NOT NULL,
  created TEXT NOT NULL,
  PRIMARY KEY (enquiry_id, version)
);
--> statement-breakpoint
CREATE TRIGGER record_quote_revision
AFTER UPDATE OF quote_version ON enquiries
WHEN NEW.quote_version <> OLD.quote_version
BEGIN
  INSERT INTO quote_revisions(enquiry_id, version, total, deposit, note, created)
  VALUES (NEW.id, NEW.quote_version, NEW.total, NEW.deposit, NEW.quote_note, NEW.updated);
END;
--> statement-breakpoint
CREATE TABLE payments (
  id TEXT PRIMARY KEY NOT NULL,
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
  kind TEXT NOT NULL CHECK (kind IN ('deposit','balance')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  reference TEXT NOT NULL UNIQUE COLLATE NOCASE,
  method TEXT NOT NULL CHECK (method IN ('mpesa','cash','bank')),
  recorded_by TEXT NOT NULL,
  created TEXT NOT NULL,
  UNIQUE (enquiry_id, kind)
);
--> statement-breakpoint
CREATE TABLE projects (
  id TEXT PRIMARY KEY NOT NULL,
  enquiry_id TEXT UNIQUE REFERENCES enquiries(id),
  title TEXT NOT NULL,
  target_day TEXT,
  tasks TEXT NOT NULL CHECK (json_valid(tasks) AND json_type(tasks) = 'array'),
  created TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE bookings (
  id TEXT PRIMARY KEY NOT NULL,
  enquiry_id TEXT NOT NULL UNIQUE REFERENCES enquiries(id),
  day TEXT NOT NULL,
  start INTEGER NOT NULL CHECK (start BETWEEN 0 AND 1439),
  duration INTEGER NOT NULL CHECK (duration > 0 AND start + duration <= 1440),
  status TEXT NOT NULL CHECK (status IN ('booked','cancelled')),
  updated TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX bookings_by_day ON bookings(day, status, start);
--> statement-breakpoint
CREATE TRIGGER prevent_booking_overlap_insert
BEFORE INSERT ON bookings WHEN NEW.status = 'booked'
BEGIN
  SELECT RAISE(ABORT, 'appointment_overlap') WHERE EXISTS (
    SELECT 1 FROM bookings b WHERE b.day = NEW.day AND b.status = 'booked'
    AND b.enquiry_id <> NEW.enquiry_id AND b.start < NEW.start + NEW.duration
    AND NEW.start < b.start + b.duration
  );
END;
--> statement-breakpoint
CREATE TRIGGER prevent_booking_overlap_update
BEFORE UPDATE OF day, start, duration, status ON bookings WHEN NEW.status = 'booked'
BEGIN
  SELECT RAISE(ABORT, 'appointment_overlap') WHERE EXISTS (
    SELECT 1 FROM bookings b WHERE b.day = NEW.day AND b.status = 'booked'
    AND b.enquiry_id <> NEW.enquiry_id AND b.start < NEW.start + NEW.duration
    AND NEW.start < b.start + b.duration
  );
END;
--> statement-breakpoint
CREATE TABLE intake_rate (
  bucket TEXT PRIMARY KEY NOT NULL,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
