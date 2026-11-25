CREATE TABLE products (
  id TEXT PRIMARY KEY NOT NULL,
  look_id TEXT REFERENCES looks(id),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('ready_to_ship','made_to_order')),
  status TEXT NOT NULL CHECK (status IN ('draft','published','retired')),
  sizing_notes TEXT,
  materials TEXT,
  care_notes TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE product_variants (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  sku TEXT NOT NULL COLLATE NOCASE UNIQUE,
  size TEXT,
  colour TEXT,
  price_minor INTEGER NOT NULL CHECK (price_minor > 0),
  lead_days INTEGER CHECK (lead_days > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);
CREATE INDEX variants_by_product ON product_variants(product_id,active);
CREATE TABLE stock_items (
  id TEXT PRIMARY KEY NOT NULL,
  variant_id TEXT UNIQUE REFERENCES product_variants(id),
  kind TEXT NOT NULL CHECK (kind IN ('finished','material')),
  sku TEXT NOT NULL COLLATE NOCASE UNIQUE,
  label TEXT NOT NULL,
  unit TEXT NOT NULL CHECK (unit IN ('each','gram','millimetre')),
  on_hand INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  CHECK (kind <> 'finished' OR (variant_id IS NOT NULL AND unit='each')),
  CHECK (kind <> 'material' OR variant_id IS NULL)
);

CREATE TABLE studio_orders (
  id TEXT PRIMARY KEY NOT NULL,
  checkout_command_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('awaiting_payment','paid','processing','ready','dispatched','fulfilled','cancelled','expired')),
  customer_name TEXT NOT NULL,
  customer_contact TEXT NOT NULL,
  fulfilment TEXT NOT NULL CHECK (fulfilment IN ('pickup','delivery')),
  private_delivery_details TEXT,
  subtotal_minor INTEGER NOT NULL CHECK (subtotal_minor > 0),
  delivery_minor INTEGER NOT NULL DEFAULT 0 CHECK (delivery_minor >= 0),
  total_minor INTEGER NOT NULL CHECK (total_minor = subtotal_minor + delivery_minor),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
);
CREATE INDEX orders_by_status ON studio_orders(status,created_at);
CREATE TABLE studio_order_lines (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES studio_orders(id),
  variant_id TEXT NOT NULL REFERENCES product_variants(id),
  sku_snapshot TEXT NOT NULL,
  title_snapshot TEXT NOT NULL,
  options_snapshot_json TEXT NOT NULL CHECK (json_valid(options_snapshot_json)),
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor > 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  UNIQUE (order_id,variant_id)
);
CREATE TABLE order_client_links (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES studio_orders(id),
  token_digest TEXT NOT NULL UNIQUE CHECK (length(token_digest) = 64),
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE TABLE stock_reservations (
  id TEXT PRIMARY KEY NOT NULL,
  stock_id TEXT NOT NULL REFERENCES stock_items(id),
  order_line_id TEXT REFERENCES studio_order_lines(id),
  project_id TEXT REFERENCES projects(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL CHECK (status IN ('held','committed','consumed','released','expired')),
  expires_utc INTEGER,
  created_at TEXT NOT NULL,
  CHECK ((order_line_id IS NOT NULL) <> (project_id IS NOT NULL)),
  CHECK (status <> 'held' OR expires_utc IS NOT NULL)
);
CREATE INDEX stock_reservations_by_stock ON stock_reservations(stock_id,status);
CREATE UNIQUE INDEX stock_order_reservation ON stock_reservations(order_line_id) WHERE order_line_id IS NOT NULL;

CREATE TRIGGER stock_hold_insert
BEFORE INSERT ON stock_reservations
WHEN NEW.status IN ('held','committed')
BEGIN
  SELECT RAISE(ABORT,'insufficient_available_stock') WHERE
    NEW.quantity + COALESCE((SELECT SUM(quantity) FROM stock_reservations
    WHERE stock_id=NEW.stock_id
      AND (status='committed' OR (status='held' AND expires_utc>unixepoch()))),0)
    > (SELECT on_hand FROM stock_items WHERE id=NEW.stock_id);
END;
CREATE TRIGGER stock_hold_update
BEFORE UPDATE OF stock_id,quantity,status,expires_utc ON stock_reservations
WHEN NEW.status IN ('held','committed')
BEGIN
  SELECT RAISE(ABORT,'insufficient_available_stock') WHERE
    NEW.quantity + COALESCE((SELECT SUM(quantity) FROM stock_reservations
    WHERE stock_id=NEW.stock_id AND id<>NEW.id
      AND (status='committed' OR (status='held' AND expires_utc>unixepoch()))),0)
    > (SELECT on_hand FROM stock_items WHERE id=NEW.stock_id);
END;
CREATE TRIGGER stock_balance_update
BEFORE UPDATE OF on_hand ON stock_items
WHEN NEW.on_hand < OLD.on_hand
BEGIN
  SELECT RAISE(ABORT,'stock_is_reserved') WHERE NEW.on_hand < COALESCE((SELECT SUM(quantity)
    FROM stock_reservations WHERE stock_id=NEW.id
    AND (status='committed' OR (status='held' AND expires_utc>unixepoch()))),0);
END;

CREATE TABLE stock_movements (
  id TEXT PRIMARY KEY NOT NULL,
  stock_id TEXT NOT NULL REFERENCES stock_items(id),
  command_id TEXT NOT NULL UNIQUE,
  reservation_id TEXT REFERENCES stock_reservations(id),
  delta INTEGER NOT NULL CHECK (delta <> 0),
  reason TEXT NOT NULL CHECK (reason IN ('purchase','sale','production','return','wastage','count','correction')),
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE studio_samples (
  id TEXT PRIMARY KEY NOT NULL,
  look_id TEXT REFERENCES looks(id),
  label TEXT NOT NULL,
  condition_note TEXT,
  retired_at TEXT
);
CREATE TABLE sample_checkouts (
  id TEXT PRIMARY KEY NOT NULL,
  sample_id TEXT NOT NULL REFERENCES studio_samples(id),
  project_id TEXT REFERENCES projects(id),
  custodian TEXT NOT NULL,
  checked_out_at TEXT NOT NULL,
  due_at TEXT,
  returned_at TEXT,
  return_condition TEXT
);
CREATE UNIQUE INDEX sample_one_active_checkout ON sample_checkouts(sample_id) WHERE returned_at IS NULL;

CREATE TABLE order_dispatches (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES studio_orders(id),
  method TEXT NOT NULL CHECK (method IN ('pickup','delivery')),
  reference TEXT,
  occurred_at TEXT NOT NULL
);
CREATE TABLE order_returns (
  id TEXT PRIMARY KEY NOT NULL,
  line_id TEXT NOT NULL REFERENCES studio_order_lines(id),
  requested_quantity INTEGER NOT NULL CHECK (requested_quantity > 0),
  status TEXT NOT NULL CHECK (status IN ('requested','approved','declined','received','resolved','cancelled')),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
