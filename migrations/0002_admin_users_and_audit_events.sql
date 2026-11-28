-- Stage 4B: manually provisioned administrators and attributable audit events.
-- Schema only: no administrator identities, credentials, or audit rows are seeded.
-- Audit retention is indefinite during initial development/testing; no purge is defined.

CREATE TABLE admin_users (
  id TEXT PRIMARY KEY NOT NULL
    CHECK (length(trim(id)) BETWEEN 1 AND 128),
  identity_issuer TEXT NOT NULL
    CHECK (length(trim(identity_issuer)) BETWEEN 1 AND 512),
  identity_subject TEXT NOT NULL
    CHECK (length(trim(identity_subject)) BETWEEN 1 AND 255),
  email TEXT NOT NULL
    CHECK (length(trim(email)) BETWEEN 1 AND 254),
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
    CHECK (length(trim(id)) BETWEEN 1 AND 128),
  actor_admin_id TEXT,
  actor_issuer TEXT,
  actor_subject TEXT,
  action TEXT NOT NULL
    CHECK (length(trim(action)) BETWEEN 1 AND 80),
  target_type TEXT
    CHECK (target_type IS NULL OR length(trim(target_type)) BETWEEN 1 AND 80),
  target_id TEXT
    CHECK (target_id IS NULL OR length(trim(target_id)) BETWEEN 1 AND 128),
  occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  request_id TEXT
    CHECK (request_id IS NULL OR length(trim(request_id)) BETWEEN 1 AND 128),
  change_summary TEXT
    CHECK (change_summary IS NULL OR length(change_summary) <= 4096),
  outcome TEXT NOT NULL
    CHECK (outcome IN ('success', 'denied', 'failure')),
  CONSTRAINT ck_admin_audit_actor_identity_pair CHECK (
    (actor_issuer IS NULL AND actor_subject IS NULL)
    OR
    (actor_issuer IS NOT NULL
      AND actor_subject IS NOT NULL
      AND length(trim(actor_issuer)) BETWEEN 1 AND 512
      AND length(trim(actor_subject)) BETWEEN 1 AND 255)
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
