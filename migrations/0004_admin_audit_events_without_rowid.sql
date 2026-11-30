-- Stage 4B: remove the hidden SQLite rowid from the audit ledger.
-- Task STAGE4B-BOOTSTRAP-ROWID-CORRECTION.
--
-- SQLite documents NEW.rowid as undefined in a BEFORE INSERT trigger when the
-- INSERT does not explicitly supply a rowid. Do not depend on a sentinel value.
-- Rebuild this TEXT-primary-key audit table WITHOUT ROWID instead. This removes
-- rowid, _rowid_ and oid as alternate conflict targets, so the permanent
-- completion marker can be protected using its declared primary key only.
--
-- Preserve every declared audit column, constraint and existing row. No audit
-- event is created, changed or deleted by the copy. This migration does not
-- change Design G's guarantee: one successful completion marker, not one Owner.

DROP TRIGGER trg_admin_audit_bootstrap_completed_once;
DROP TRIGGER trg_admin_audit_bootstrap_completed_requires_owner;
DROP TRIGGER trg_admin_audit_bootstrap_completed_positive_rowid;
DROP TRIGGER trg_admin_audit_bootstrap_completed_no_replace;
DROP TRIGGER trg_admin_audit_bootstrap_completed_no_update;
DROP TRIGGER trg_admin_audit_bootstrap_completed_no_delete;

CREATE TABLE admin_audit_events_rebuilt (
  id TEXT PRIMARY KEY NOT NULL
    CHECK (
      typeof(id) = 'text'
      AND instr(id, char(0)) = 0
      AND length(id) <= 128
      AND length(trim(id, char(9,10,11,12,13,32))) >= 1
    ),
  actor_admin_id TEXT,
  actor_issuer TEXT,
  actor_subject TEXT,
  action TEXT NOT NULL
    CHECK (
      typeof(action) = 'text'
      AND instr(action, char(0)) = 0
      AND length(action) <= 80
      AND length(trim(action, char(9,10,11,12,13,32))) >= 1
    ),
  target_type TEXT
    CHECK (target_type IS NULL OR (
      typeof(target_type) = 'text'
      AND instr(target_type, char(0)) = 0
      AND length(target_type) <= 80
      AND length(trim(target_type, char(9,10,11,12,13,32))) >= 1
    )),
  target_id TEXT
    CHECK (target_id IS NULL OR (
      typeof(target_id) = 'text'
      AND instr(target_id, char(0)) = 0
      AND length(target_id) <= 128
      AND length(trim(target_id, char(9,10,11,12,13,32))) >= 1
    )),
  occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  request_id TEXT
    CHECK (request_id IS NULL OR (
      typeof(request_id) = 'text'
      AND instr(request_id, char(0)) = 0
      AND length(request_id) <= 128
      AND length(trim(request_id, char(9,10,11,12,13,32))) >= 1
    )),
  change_summary TEXT
    CHECK (change_summary IS NULL OR (
      typeof(change_summary) = 'text'
      AND instr(change_summary, char(0)) = 0
      AND length(change_summary) <= 4096
    )),
  outcome TEXT NOT NULL
    CHECK (outcome IN ('success', 'denied', 'failure')),
  CONSTRAINT ck_admin_audit_actor_identity_pair CHECK (
    (actor_issuer IS NULL AND actor_subject IS NULL)
    OR
    (actor_issuer IS NOT NULL
      AND actor_subject IS NOT NULL
      AND typeof(actor_issuer) = 'text'
      AND instr(actor_issuer, char(0)) = 0
      AND length(actor_issuer) <= 512
      AND length(trim(actor_issuer, char(9,10,11,12,13,32))) >= 1
      AND typeof(actor_subject) = 'text'
      AND instr(actor_subject, char(0)) = 0
      AND length(actor_subject) <= 255
      AND length(trim(actor_subject, char(9,10,11,12,13,32))) >= 1)
  ),
  CONSTRAINT fk_admin_audit_actor
    FOREIGN KEY (actor_admin_id)
    REFERENCES admin_users(id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
) WITHOUT ROWID;

INSERT INTO admin_audit_events_rebuilt (
  id, actor_admin_id, actor_issuer, actor_subject, action, target_type,
  target_id, occurred_at, request_id, change_summary, outcome
)
SELECT
  id, actor_admin_id, actor_issuer, actor_subject, action, target_type,
  target_id, occurred_at, request_id, change_summary, outcome
FROM admin_audit_events;

DROP TABLE admin_audit_events;
ALTER TABLE admin_audit_events_rebuilt RENAME TO admin_audit_events;

CREATE INDEX idx_admin_audit_events_occurred_at
  ON admin_audit_events (occurred_at);

CREATE INDEX idx_admin_audit_events_actor_time
  ON admin_audit_events (actor_admin_id, occurred_at);

CREATE INDEX idx_admin_audit_events_target_time
  ON admin_audit_events (target_type, target_id, occurred_at);

CREATE UNIQUE INDEX uq_admin_audit_bootstrap_completed
  ON admin_audit_events (action)
  WHERE action = 'admin.bootstrap_completed' AND outcome = 'success';

CREATE TRIGGER trg_admin_audit_bootstrap_completed_once
BEFORE INSERT ON admin_audit_events
WHEN NEW.action = 'admin.bootstrap_completed'
  AND NEW.outcome = 'success'
  AND EXISTS (
    SELECT 1 FROM admin_audit_events
    WHERE action = 'admin.bootstrap_completed' AND outcome = 'success'
  )
BEGIN
  SELECT RAISE(ABORT, 'bootstrap already completed');
END;

CREATE TRIGGER trg_admin_audit_bootstrap_completed_requires_owner
BEFORE INSERT ON admin_audit_events
WHEN NEW.action = 'admin.bootstrap_completed'
  AND NEW.outcome = 'success'
  AND NOT EXISTS (
    SELECT 1 FROM admin_audit_events
    WHERE action = 'admin.bootstrap_completed' AND outcome = 'success'
  )
  AND NOT EXISTS (
    SELECT 1 FROM admin_users
    WHERE id = NEW.actor_admin_id
      AND id = NEW.target_id
      AND NEW.target_type = 'admin_user'
      AND identity_issuer = NEW.actor_issuer
      AND identity_subject = NEW.actor_subject
      AND role = 'owner'
      AND status = 'active'
  )
BEGIN
  SELECT RAISE(ABORT, 'bootstrap completion event must identify an active Owner');
END;

-- REPLACE can no longer collide on a hidden rowid because this table has none.
-- The declared TEXT primary key is the only supported conflict target.
CREATE TRIGGER trg_admin_audit_bootstrap_completed_no_replace
BEFORE INSERT ON admin_audit_events
WHEN NOT (NEW.action IS 'admin.bootstrap_completed' AND NEW.outcome IS 'success')
  AND EXISTS (
    SELECT 1 FROM admin_audit_events
    WHERE id = NEW.id
      AND action = 'admin.bootstrap_completed' AND outcome = 'success'
  )
BEGIN
  SELECT RAISE(ABORT, 'bootstrap completion event is permanent');
END;

CREATE TRIGGER trg_admin_audit_bootstrap_completed_no_update
BEFORE UPDATE ON admin_audit_events
WHEN (OLD.action = 'admin.bootstrap_completed' AND OLD.outcome = 'success')
  OR (NEW.action = 'admin.bootstrap_completed' AND NEW.outcome = 'success')
  OR (
    NEW.id <> OLD.id
    AND EXISTS (
      SELECT 1 FROM admin_audit_events
      WHERE id = NEW.id
        AND action = 'admin.bootstrap_completed' AND outcome = 'success'
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'bootstrap completion event is permanent');
END;

CREATE TRIGGER trg_admin_audit_bootstrap_completed_no_delete
BEFORE DELETE ON admin_audit_events
WHEN OLD.action = 'admin.bootstrap_completed' AND OLD.outcome = 'success'
BEGIN
  SELECT RAISE(ABORT, 'bootstrap completion event is permanent');
END;
