CREATE TABLE commission_cancellation_resolutions (
  project_id TEXT PRIMARY KEY NOT NULL REFERENCES commission_production(project_id),
  id TEXT NOT NULL UNIQUE REFERENCES commission_commands(operation),
  received_minor INTEGER NOT NULL CHECK (received_minor >= 0),
  refund_minor INTEGER NOT NULL CHECK (refund_minor >= 0),
  retained_minor INTEGER NOT NULL CHECK (retained_minor >= 0),
  settlement_id TEXT UNIQUE REFERENCES commission_settlements(id),
  reason TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  CHECK (received_minor = refund_minor + retained_minor),
  CHECK ((refund_minor > 0 AND settlement_id IS NOT NULL) OR (refund_minor = 0 AND settlement_id IS NULL))
);
--> statement-breakpoint
UPDATE bookings SET status='cancelled',updated=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE status='booked'
  AND (day>date('now','+3 hours') OR (
    day=date('now','+3 hours') AND start>=strftime('%H','now','+3 hours')*60+strftime('%M','now','+3 hours')
  ))
  AND EXISTS (SELECT 1 FROM commission_summary c WHERE c.enquiry_id=bookings.enquiry_id AND c.status='delivered');
