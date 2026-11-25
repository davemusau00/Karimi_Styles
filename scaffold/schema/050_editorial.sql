CREATE TABLE editorial_entries (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('home','look','collection','journal','portfolio','event')),
  slug TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('active','archived')),
  legacy_look_id TEXT REFERENCES looks(id),
  created_at TEXT NOT NULL,
  UNIQUE (kind,slug)
);
CREATE TABLE editorial_revisions (
  id TEXT PRIMARY KEY NOT NULL,
  entry_id TEXT NOT NULL REFERENCES editorial_entries(id),
  version INTEGER NOT NULL CHECK (version > 0),
  state TEXT NOT NULL CHECK (state IN ('draft','in_review','approved','scheduled','published','archived')),
  title TEXT NOT NULL,
  summary TEXT,
  blocks_json TEXT NOT NULL CHECK (json_valid(blocks_json) AND json_type(blocks_json) = 'array'),
  seo_title TEXT,
  seo_description TEXT,
  locale TEXT NOT NULL DEFAULT 'en-KE',
  scheduled_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (entry_id,version),
  UNIQUE (entry_id,id),
  CHECK (state <> 'scheduled' OR scheduled_at IS NOT NULL)
);
CREATE INDEX editorial_scheduled ON editorial_revisions(state,scheduled_at);
CREATE TABLE editorial_publications (
  entry_id TEXT PRIMARY KEY REFERENCES editorial_entries(id),
  revision_id TEXT NOT NULL,
  published_at TEXT NOT NULL,
  published_by TEXT NOT NULL,
  FOREIGN KEY (entry_id,revision_id) REFERENCES editorial_revisions(entry_id,id)
);
CREATE TABLE editorial_redirects (
  old_path TEXT PRIMARY KEY NOT NULL,
  entry_id TEXT NOT NULL REFERENCES editorial_entries(id),
  created_at TEXT NOT NULL
);
CREATE TABLE editorial_relationships (
  revision_id TEXT NOT NULL REFERENCES editorial_revisions(id),
  related_entry_id TEXT NOT NULL REFERENCES editorial_entries(id),
  relationship TEXT NOT NULL CHECK (relationship IN ('includes','featured','related','credits')),
  position INTEGER NOT NULL CHECK (position >= 0),
  PRIMARY KEY (revision_id,relationship,related_entry_id)
);

CREATE TABLE editorial_media (
  id TEXT PRIMARY KEY NOT NULL,
  private_file_id TEXT NOT NULL REFERENCES private_files(id),
  creator_credit TEXT,
  subject_credit TEXT,
  alt_text TEXT NOT NULL,
  source_label TEXT,
  state TEXT NOT NULL CHECK (state IN ('draft','cleared','restricted','retired')),
  recorded_at TEXT NOT NULL
);
CREATE TABLE media_clearances (
  media_id TEXT NOT NULL REFERENCES editorial_media(id),
  usage TEXT NOT NULL CHECK (usage IN ('editorial','portfolio','commerce','social','event')),
  document_id TEXT REFERENCES private_files(id),
  expires_at TEXT,
  approved_at TEXT NOT NULL,
  revoked_at TEXT,
  PRIMARY KEY (media_id,usage)
);
CREATE TABLE media_derivatives (
  media_id TEXT NOT NULL REFERENCES editorial_media(id),
  profile TEXT NOT NULL CHECK (profile IN ('thumbnail','portrait','landscape','square','detail')),
  object_key TEXT NOT NULL UNIQUE,
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  PRIMARY KEY (media_id,profile)
);
CREATE TABLE editorial_revision_media (
  revision_id TEXT NOT NULL REFERENCES editorial_revisions(id),
  media_id TEXT NOT NULL REFERENCES editorial_media(id),
  usage TEXT NOT NULL CHECK (usage IN ('editorial','portfolio','commerce','social','event')),
  position INTEGER NOT NULL CHECK (position >= 0),
  PRIMARY KEY (revision_id,position)
);
