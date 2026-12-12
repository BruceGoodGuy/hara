-- hara-audit: append-only. The application role only inserts; triggers block edits.
CREATE TABLE audit_events (
  id          TEXT PRIMARY KEY,
  ts          INTEGER NOT NULL,
  actor_type  TEXT NOT NULL CHECK (actor_type IN ('user', 'admin', 'system')),
  actor_id    TEXT,
  action      TEXT NOT NULL,
  target      TEXT,
  ip_hash     TEXT,
  ua_hash     TEXT,
  request_id  TEXT,
  meta_json   TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(meta_json))
);
CREATE INDEX audit_actor_ts_idx ON audit_events (actor_id, ts);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_events
BEGIN SELECT RAISE(ABORT, 'audit_events is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_events
BEGIN SELECT RAISE(ABORT, 'audit_events is append-only'); END;
