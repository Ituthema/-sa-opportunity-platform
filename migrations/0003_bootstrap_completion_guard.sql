-- Stage 4B: database-enforced one-time first-Owner completion invariant.
-- Task STAGE4B-BOOTSTRAP-DB-GUARD. Design G: audit-table completion marker with a
-- success-scoped unique index and triggers. ADR-0002 reconciliation is pending.
-- Schema only: no administrator identities or audit rows are created.
--
-- Scope: the unique index and triggers stop ordinary application DML and concurrent
-- duplicate attempts from creating a second successful completion event or from
-- altering or removing the first. They are not cryptographic immutability and do not
-- protect against an operator who can alter the database schema.
--
-- Only an event with action admin.bootstrap_completed AND outcome success is the
-- completion marker. Denied and failure events that reuse the action do not consume it.
-- BEFORE triggers run before SQLite resolves conflicts, so they stop OR REPLACE from
-- deleting the marker; the DELETE trigger alone would not fire for a REPLACE. A REPLACE
-- can conflict on the primary key id OR on the implicit rowid, so both are guarded.
-- When no rowid is supplied, SQLite exposes NEW.rowid as -1 in BEFORE INSERT triggers;
-- the marker is therefore required to have a positive rowid.
--
-- The first marker must identify an existing active Owner as both actor and target.
-- This does not limit the number of Owners: plain admin_users inserts remain possible.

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

CREATE TRIGGER trg_admin_audit_bootstrap_completed_positive_rowid
AFTER INSERT ON admin_audit_events
WHEN NEW.action = 'admin.bootstrap_completed'
  AND NEW.outcome = 'success'
  AND NEW.rowid < 1
BEGIN
  SELECT RAISE(ABORT, 'bootstrap completion event requires a positive rowid');
END;

CREATE TRIGGER trg_admin_audit_bootstrap_completed_no_replace
BEFORE INSERT ON admin_audit_events
WHEN NOT (NEW.action IS 'admin.bootstrap_completed' AND NEW.outcome IS 'success')
  AND EXISTS (
    SELECT 1 FROM admin_audit_events
    WHERE (id = NEW.id OR rowid = NEW.rowid)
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
    (NEW.id <> OLD.id OR NEW.rowid <> OLD.rowid)
    AND EXISTS (
      SELECT 1 FROM admin_audit_events
      WHERE (id = NEW.id OR rowid = NEW.rowid)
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
