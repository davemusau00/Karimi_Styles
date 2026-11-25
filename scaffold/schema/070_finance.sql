CREATE TABLE finance_payment_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  enquiry_id TEXT REFERENCES enquiries(id),
  order_id TEXT REFERENCES studio_orders(id),
  purpose TEXT NOT NULL CHECK (purpose IN ('deposit','balance','order','change_order')),
  change_order_id TEXT REFERENCES commission_change_orders(id),
  provider TEXT NOT NULL,
  command_id TEXT NOT NULL UNIQUE,
  provider_request_id TEXT,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'KES' CHECK (currency='KES'),
  status TEXT NOT NULL CHECK (status IN ('created','pending','succeeded','failed','needs_review')),
  expires_at TEXT,
  created_at TEXT NOT NULL,
  CHECK ((enquiry_id IS NOT NULL) <> (order_id IS NOT NULL)),
  CHECK ((order_id IS NOT NULL) = (purpose = 'order')),
  CHECK ((change_order_id IS NOT NULL) = (purpose = 'change_order')),
  UNIQUE (provider,provider_request_id)
);
CREATE TABLE finance_provider_events (
  provider TEXT NOT NULL,
  event_key TEXT NOT NULL,
  attempt_id TEXT REFERENCES finance_payment_attempts(id),
  payload_digest TEXT NOT NULL,
  event_type TEXT NOT NULL,
  received_at TEXT NOT NULL,
  processed_at TEXT,
  PRIMARY KEY (provider,event_key)
);
CREATE TABLE finance_receipts (
  id TEXT PRIMARY KEY NOT NULL,
  enquiry_id TEXT REFERENCES enquiries(id),
  order_id TEXT REFERENCES studio_orders(id),
  legacy_payment_id TEXT UNIQUE REFERENCES payments(id),
  attempt_id TEXT UNIQUE REFERENCES finance_payment_attempts(id),
  method TEXT NOT NULL CHECK (method IN ('mpesa','cash','bank','card','other')),
  external_reference TEXT COLLATE NOCASE NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  received_at TEXT NOT NULL,
  verified_by TEXT,
  CHECK ((enquiry_id IS NOT NULL) <> (order_id IS NOT NULL)),
  UNIQUE (method,external_reference)
);
CREATE TABLE finance_exceptions (
  id TEXT PRIMARY KEY NOT NULL,
  attempt_id TEXT REFERENCES finance_payment_attempts(id),
  provider TEXT,
  event_key TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('late','mismatch','unmatched','duplicate_reference','refund_failed','other')),
  status TEXT NOT NULL CHECK (status IN ('open','resolved','dismissed')),
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  reviewed_by TEXT,
  FOREIGN KEY (provider,event_key) REFERENCES finance_provider_events(provider,event_key)
);
CREATE INDEX finance_exceptions_open ON finance_exceptions(status,created_at);
CREATE TABLE finance_refunds (
  id TEXT PRIMARY KEY NOT NULL,
  receipt_id TEXT NOT NULL REFERENCES finance_receipts(id),
  command_id TEXT NOT NULL UNIQUE,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('requested','approved','processing','completed','failed','cancelled','declined')),
  provider_reference TEXT,
  approved_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TRIGGER refund_limit_insert
BEFORE INSERT ON finance_refunds WHEN NEW.status IN ('approved','processing','completed')
BEGIN
  SELECT RAISE(ABORT,'refund_amount_exceeds_receipt') WHERE NEW.amount_minor + COALESCE((SELECT SUM(amount_minor)
    FROM finance_refunds WHERE receipt_id=NEW.receipt_id AND status IN ('approved','processing','completed')),0)
    > (SELECT amount_minor FROM finance_receipts WHERE id=NEW.receipt_id);
END;
CREATE TRIGGER refund_limit_update
BEFORE UPDATE OF receipt_id,amount_minor,status ON finance_refunds
WHEN NEW.status IN ('approved','processing','completed')
BEGIN
  SELECT RAISE(ABORT,'refund_amount_exceeds_receipt') WHERE NEW.amount_minor + COALESCE((SELECT SUM(amount_minor)
    FROM finance_refunds WHERE receipt_id=NEW.receipt_id AND id<>NEW.id AND status IN ('approved','processing','completed')),0)
    > (SELECT amount_minor FROM finance_receipts WHERE id=NEW.receipt_id);
END;

CREATE TABLE finance_documents (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('quote','receipt','order_confirmation','payment_acknowledgement','credit_note')),
  enquiry_id TEXT REFERENCES enquiries(id),
  order_id TEXT REFERENCES studio_orders(id),
  version INTEGER NOT NULL CHECK (version > 0),
  source_snapshot_json TEXT NOT NULL CHECK (json_valid(source_snapshot_json)),
  private_file_id TEXT REFERENCES private_files(id),
  external_tax_reference TEXT,
  created_at TEXT NOT NULL,
  CHECK ((enquiry_id IS NOT NULL) <> (order_id IS NOT NULL))
);
CREATE TABLE finance_exports (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('payments','orders','profitability','exceptions')),
  from_at TEXT NOT NULL,
  to_at TEXT NOT NULL,
  file_id TEXT REFERENCES private_files(id),
  requested_by TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('requested','ready','failed','expired')),
  created_at TEXT NOT NULL
);
