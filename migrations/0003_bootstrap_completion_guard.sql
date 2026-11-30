-- Stage 4B: database-enforced one-time first-Owner completion invariant.
-- Task STAGE4B-BOOTSTRAP-DB-GUARD. Design: ADR-0002 D-2 as decided by the Owner
-- (audit-table completion marker with a success-scoped unique index and triggers).
-- Schema only: no administrator identities or audit rows are created.
--
-- Scope: the unique index and triggers stop ordinary application DML and concurrent
-- duplicate attempts from creating a second successful completion event or from
-- altering or removing the first. They are not cryptographic immutability and do not
-- protect against an operator who can alter the database schema.
--
-- Only an event with action admin.bootstrap_completed AND outcome success is the
-- completion marker. Denied and failure events that reuse the action do not consume it.
-- BEFORE INSERT triggers run before SQLite resolves conflicts, so INSERT OR REPLACE
-- cannot delete the marker, and the DELETE trigger alone would not fire for a REPLACE.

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

CREATE TRIGGER trg_admin_audit_bootstrap_completed_no_replace
BEFORE INSERT ON admin_audit_events
WHEN EXISTS (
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
