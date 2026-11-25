CREATE TABLE enquiry_client_links (
  id TEXT PRIMARY KEY NOT NULL,
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
  token_digest TEXT NOT NULL UNIQUE CHECK (length(token_digest)=64),
  command_id TEXT,
  source TEXT NOT NULL CHECK (source IN ('legacy','intake','replacement')),
  issued_by TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL CHECK (expires_at>issued_at),
  revoked_at TEXT,
  revoked_by TEXT,
  UNIQUE (enquiry_id,command_id)
);
--> statement-breakpoint
CREATE INDEX enquiry_client_links_by_enquiry ON enquiry_client_links(enquiry_id);
--> statement-breakpoint
CREATE TABLE enquiry_followups (
  enquiry_id TEXT PRIMARY KEY NOT NULL REFERENCES enquiries(id),
  source TEXT CHECK (source IN ('website','whatsapp','instagram','referral','direct','other')),
  next_action TEXT,
  due_day TEXT,
  outcome_reason TEXT,
  quote_requested_version INTEGER,
  quote_requested_at TEXT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision>0),
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX enquiry_followups_by_due ON enquiry_followups(due_day);
--> statement-breakpoint
ALTER TABLE enquiries ADD COLUMN quote_expires_at TEXT;
--> statement-breakpoint
ALTER TABLE quote_revisions ADD COLUMN expires_at TEXT;
--> statement-breakpoint
DROP TRIGGER record_quote_revision;
--> statement-breakpoint
CREATE TRIGGER record_quote_revision
AFTER UPDATE OF quote_version ON enquiries
WHEN NEW.quote_version <> OLD.quote_version
BEGIN
  INSERT INTO quote_revisions(enquiry_id,version,total,deposit,note,created,expires_at)
  VALUES (NEW.id,NEW.quote_version,NEW.total,NEW.deposit,NEW.quote_note,NEW.updated,NEW.quote_expires_at);
END;
