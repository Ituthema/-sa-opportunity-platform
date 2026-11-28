import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

const migrationPaths = [
  new URL("../migrations/0001_initial_opportunities.sql", import.meta.url),
  new URL("../migrations/0002_admin_users_and_audit_events.sql", import.meta.url),
];

async function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const path of migrationPaths) {
    db.exec(await readFile(path, "utf8"));
  }
  return db;
}

function insertAdmin(db, overrides = {}) {
  const values = {
    id: "admin-1",
    identity_issuer: "https://example.cloudflareaccess.com",
    identity_subject: "synthetic-subject-1",
    email: "owner@example.test",
    role: "owner",
    ...overrides,
  };
  db.prepare(`
    INSERT INTO admin_users
      (id, identity_issuer, identity_subject, email, role
       ${"status" in values ? ", status" : ""})
    VALUES (?, ?, ?, ?, ? ${"status" in values ? ", ?" : ""})
  `).run(
    values.id,
    values.identity_issuer,
    values.identity_subject,
    values.email,
    values.role,
    ...("status" in values ? [values.status] : []),
  );
}

function insertAudit(db, overrides = {}) {
  const values = {
    id: "audit-1",
    actor_admin_id: "admin-1",
    actor_issuer: "https://example.cloudflareaccess.com",
    actor_subject: "synthetic-subject-1",
    action: "admin.bootstrap_completed",
    target_type: "admin_user",
    target_id: "admin-1",
    outcome: "success",
    ...overrides,
  };
  db.prepare(`
    INSERT INTO admin_audit_events
      (id, actor_admin_id, actor_issuer, actor_subject, action,
       target_type, target_id, outcome)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    values.id,
    values.actor_admin_id,
    values.actor_issuer,
    values.actor_subject,
    values.action,
    values.target_type,
    values.target_id,
    values.outcome,
  );
}

test("applies the complete migration chain and preserves opportunities schema", async () => {
  const db = await createDatabase();
  try {
    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    ).all().map((row) => row.name);

    assert.deepEqual(tables, [
      "admin_audit_events",
      "admin_users",
      "opportunities",
    ]);

    const indexes = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'index'",
    ).all().map((row) => row.name);

    for (const name of [
      "idx_admin_users_status_role",
      "idx_admin_audit_events_occurred_at",
      "idx_admin_audit_events_actor_time",
      "idx_admin_audit_events_target_time",
    ]) {
      assert.ok(indexes.includes(name), `missing index: ${name}`);
    }

    assert.ok(indexes.includes("idx_opportunities_status_closing_date"));
  } finally {
    db.close();
  }
});

test("accepts a synthetic admin and defaults new accounts to disabled", async () => {
  const db = await createDatabase();
  try {
    insertAdmin(db);
    const row = db.prepare(
      "SELECT status, role FROM admin_users WHERE id = ?",
    ).get("admin-1");
    assert.equal(row.status, "disabled");
    assert.equal(row.role, "owner");
  } finally {
    db.close();
  }
});

test("enforces issuer plus subject uniqueness but does not make email unique", async () => {
  const db = await createDatabase();
  try {
    insertAdmin(db);
    assert.throws(() => insertAdmin(db, {
      id: "admin-2",
      email: "different@example.test",
    }), /UNIQUE constraint failed/);

    insertAdmin(db, {
      id: "admin-3",
      identity_issuer: "https://another.cloudflareaccess.com",
      identity_subject: "synthetic-subject-3",
      email: "owner@example.test",
      role: "editor",
    });
    assert.equal(db.prepare(
      "SELECT COUNT(*) AS count FROM admin_users WHERE email = ?",
    ).get("owner@example.test").count, 2);
  } finally {
    db.close();
  }
});

test("rejects unknown roles, statuses and blank identity fields", async () => {
  const db = await createDatabase();
  try {
    assert.throws(() => insertAdmin(db, { role: "superuser" }), /CHECK constraint failed/);
    assert.throws(() => insertAdmin(db, { status: "pending" }), /CHECK constraint failed/);
    assert.throws(() => insertAdmin(db, { identity_issuer: "   " }), /CHECK constraint failed/);
    assert.throws(() => insertAdmin(db, { identity_subject: "   " }), /CHECK constraint failed/);
    assert.throws(() => insertAdmin(db, { email: "   " }), /CHECK constraint failed/);
  } finally {
    db.close();
  }
});

test("enforces audit outcome, paired provider identity and actor foreign key", async () => {
  const db = await createDatabase();
  try {
    insertAdmin(db);
    insertAudit(db);
    assert.throws(() => insertAudit(db, {
      id: "audit-invalid-outcome",
      outcome: "maybe",
    }), /CHECK constraint failed/);
    assert.throws(() => insertAudit(db, {
      id: "audit-unpaired-identity",
      actor_issuer: null,
    }), /CHECK constraint failed/);
    assert.throws(() => insertAudit(db, {
      id: "audit-missing-actor",
      actor_admin_id: "does-not-exist",
    }), /FOREIGN KEY constraint failed/);
  } finally {
    db.close();
  }
});

test("restricts deletion of admins referenced by provisioning or audit history", async () => {
  const db = await createDatabase();
  try {
    insertAdmin(db);
    insertAdmin(db, {
      id: "admin-2",
      identity_subject: "synthetic-subject-2",
      email: "editor@example.test",
      role: "editor",
      status: "disabled",
    });
    db.prepare("UPDATE admin_users SET provisioned_by_admin_id = ? WHERE id = ?")
      .run("admin-1", "admin-2");
    insertAudit(db);
    assert.throws(
      () => db.prepare("DELETE FROM admin_users WHERE id = ?").run("admin-1"),
      /FOREIGN KEY constraint failed/,
    );
  } finally {
    db.close();
  }
});

test("rolls back a sensitive account change when its audit insert fails", async () => {
  const db = await createDatabase();
  try {
    insertAdmin(db);
    db.exec("BEGIN");
    db.prepare("UPDATE admin_users SET status = 'active' WHERE id = ?").run("admin-1");
    assert.throws(() => insertAudit(db, {
      id: "audit-bad",
      outcome: "not-an-outcome",
    }), /CHECK constraint failed/);
    db.exec("ROLLBACK");

    assert.equal(db.prepare(
      "SELECT status FROM admin_users WHERE id = ?",
    ).get("admin-1").status, "disabled");
  } finally {
    db.close();
  }
});
