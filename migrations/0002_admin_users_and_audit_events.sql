-- Stage 4B: manually provisioned administrators and attributable audit events.
-- Schema only: no administrator identities, credentials, or audit rows are seeded.
-- Audit retention is indefinite during initial development/testing; no purge is defined.
-- Bounded text must be TEXT (not BLOB), contain no NUL, fit its limit including any
-- padding, and not consist only of ASCII whitespace. Unicode spaces are not checked.

CREATE TABLE admin_users (
  id TEXT PRIMARY KEY NOT NULL
    CHECK (
      typeof(id) = 'text'
      AND instr(id, char(0)) = 0
      AND length(id) <= 128
      AND length(trim(id, char(9,10,11,12,13,32))) >= 1
    ),
  identity_issuer TEXT NOT NULL
    CHECK (
      typeof(identity_issuer) = 'text'
      AND instr(identity_issuer, char(0)) = 0
      AND length(identity_issuer) <= 512
      AND length(trim(identity_issuer, char(9,10,11,12,13,32))) >= 1
    ),
  identity_subject TEXT NOT NULL
    CHECK (
      typeof(identity_subject) = 'text'
      AND instr(identity_subject, char(0)) = 0
      AND length(identity_subject) <= 255
      AND length(trim(identity_subject, char(9,10,11,12,13,32))) >= 1
    ),
  email TEXT NOT NULL
    CHECK (
      typeof(email) = 'text'
      AND instr(email, char(0)) = 0
      AND length(email) <= 254
      AND length(trim(email, char(9,10,11,12,13,32))) >= 1
    ),
  role TEXT NOT NULL
    CHECK (role IN ('owner', 'editor', 'reviewer')),
  status TEXT NOT NULL DEFAULT 'disabled'
    CHECK (status IN ('active', 'disabled')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  provisioned_by_admin_id TEXT,
  CONSTRAINT uq_admin_users_identity UNIQUE (identity_issuer, identity_subject),
  CONSTRAINT fk_admin_users_provisioned_by
    FOREIGN KEY (provisioned_by_admin_id)
    REFERENCES admin_users(id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX idx_admin_users_status_role
  ON admin_users (status, role);

CREATE TABLE admin_audit_events (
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
);

CREATE INDEX idx_admin_audit_events_occurred_at
  ON admin_audit_events (occurred_at);

CREATE INDEX idx_admin_audit_events_actor_time
  ON admin_audit_events (actor_admin_id, occurred_at);

CREATE INDEX idx_admin_audit_events_target_time
  ON admin_audit_events (target_type, target_id, occurred_at);
