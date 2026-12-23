// Proves the proposed admin audit/Owner invariants against disposable LOCAL D1.
// The fixture is built from the repository's pinned migrations and Wrangler runtime.
// No .wrangler state, remote D1 binding, production migration or live identity is used.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, afterEach, before, describe, test } from "node:test";
import { getPlatformProxy } from "wrangler";

const root = process.cwd();
const localEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("CLOUDFLARE_")));
const wrangler = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const databaseName = "admin-d1-atomicity-proof";
const issuer = "https://example.cloudflareaccess.com";
const migrations = [
  "0001_initial_opportunities.sql",
  "0002_admin_users_and_audit_events.sql",
  "0003_bootstrap_completion_guard.sql",
  "0004_admin_audit_events_without_rowid.sql",
];

let directory;
let template;
let sequence = 0;
const proxies = new Set();

function writeConfig(project) {
  writeFileSync(
    join(project, "wrangler.jsonc"),
    JSON.stringify({
      name: databaseName,
      compatibility_date: "2026-11-14",
      d1_databases: [
        {
          binding: "DB",
          database_name: databaseName,
          database_id: "00000000-0000-0000-0000-000000000000",
          migrations_dir: "migrations",
        },
      ],
    }),
  );
}

function createTemplate() {
  const project = join(directory, "template");
  mkdirSync(join(project, "migrations"), { recursive: true });
  for (const file of migrations) {
    cpSync(resolve(root, "migrations", file), join(project, "migrations", file));
  }
  writeConfig(project);
  const result = spawnSync(
    process.execPath,
    [
      wrangler,
      "d1",
      "migrations",
      "apply",
      databaseName,
      "--local",
      "--config",
      join(project, "wrangler.jsonc"),
      "--persist-to",
      join(project, "state"),
    ],
    {
      cwd: project,
      encoding: "utf8",
      env: { ...localEnv, CI: "true", WRANGLER_SEND_METRICS: "false" },
    },
  );
  const output = `${result.stdout}\n${result.stderr}`;
  assert.equal(result.status, 0, output);
  return project;
}

async function open(project) {
  const proxy = await getPlatformProxy({
    configPath: join(project, "wrangler.jsonc"),
    persist: { path: join(project, "state", "v3") },
    remoteBindings: false,
    envFiles: [],
  });
  proxies.add(proxy);
  return proxy;
}

async function freshDatabase() {
  const project = join(directory, `run-${++sequence}`);
  mkdirSync(project, { recursive: true });
  cpSync(join(template, "state"), join(project, "state"), { recursive: true });
  writeConfig(project);
  return (await open(project)).env.DB;
}

async function all(db, sql, ...values) {
  const { results } = await db.prepare(sql).bind(...values).all();
  return results.map((row) => ({ ...row }));
}

async function count(db, table) {
  const [row] = await all(db, `SELECT COUNT(*) AS total FROM ${table}`);
  return row.total;
}

function insertAdmin(db, id, role = "editor", status = "active") {
  return db
    .prepare(
      "INSERT INTO admin_users (id, identity_issuer, identity_subject, email, role, status) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(id, issuer, `subject-${id}`, `${id}@example.test`, role, status);
}

function insertAudit(db, id, action = "admin.test_event", outcome = "success") {
  return db
    .prepare(
      "INSERT INTO admin_audit_events (id, actor_admin_id, actor_issuer, actor_subject, action, target_type, target_id, outcome) VALUES (?, 'owner-1', ?, 'subject-owner-1', ?, 'admin_user', 'target-1', ?)",
    )
    .bind(id, issuer, action, outcome);
}

async function assertProofRejects(promise, expectedMessage) {
  await assert.rejects(promise, (error) => {
    assert.match(error?.message ?? String(error), expectedMessage);
    return true;
  });
}

async function installAuditImmutability(db) {
  await db
    .prepare(`
      CREATE TRIGGER proof_admin_audit_no_update
      BEFORE UPDATE ON admin_audit_events
      BEGIN
        SELECT RAISE(ABORT, 'proof audit rows are immutable');
      END
    `)
    .run();
  await db
    .prepare(`
      CREATE TRIGGER proof_admin_audit_no_delete
      BEFORE DELETE ON admin_audit_events
      BEGIN
        SELECT RAISE(ABORT, 'proof audit rows are immutable');
      END
    `)
    .run();
}

async function installReplaceGuards(db) {
  await db.prepare(`
    CREATE TRIGGER proof_admin_audit_reject_replace
    BEFORE INSERT ON admin_audit_events
    WHEN EXISTS (SELECT 1 FROM admin_audit_events WHERE id = NEW.id)
    BEGIN
      SELECT RAISE(ABORT, 'proof audit rows are immutable');
    END
  `).run();
  await db.prepare(`
    CREATE TRIGGER proof_admin_users_reject_replace_active_owner
    BEFORE INSERT ON admin_users
    WHEN EXISTS (
      SELECT 1 FROM admin_users
      WHERE role = 'owner' AND status = 'active'
        AND (
          id = NEW.id
          OR (identity_issuer = NEW.identity_issuer AND identity_subject = NEW.identity_subject)
          OR rowid = NEW.rowid
        )
    )
    BEGIN
      SELECT RAISE(ABORT, 'proof cannot REPLACE an active Owner');
    END
  `).run();
  await db.prepare(`
    CREATE TRIGGER proof_admin_users_reject_update_collision_with_active_owner
    BEFORE UPDATE ON admin_users
    WHEN EXISTS (
      SELECT 1 FROM admin_users
      WHERE rowid <> OLD.rowid
        AND role = 'owner' AND status = 'active'
        AND (
          id = NEW.id
          OR (identity_issuer = NEW.identity_issuer AND identity_subject = NEW.identity_subject)
          OR rowid = NEW.rowid
        )
    )
    BEGIN
      SELECT RAISE(ABORT, 'proof cannot collide with an active Owner');
    END
  `).run();
}

async function installLastOwnerGuard(db) {
  await db
    .prepare(`
      CREATE TRIGGER proof_admin_users_preserve_last_active_owner_update
      BEFORE UPDATE OF role, status ON admin_users
      WHEN OLD.role = 'owner'
        AND OLD.status = 'active'
        AND (NEW.role IS NOT 'owner' OR NEW.status IS NOT 'active')
        AND (
          SELECT COUNT(*) FROM admin_users
          WHERE role = 'owner' AND status = 'active'
        ) <= 1
      BEGIN
        SELECT RAISE(ABORT, 'cannot remove the final active Owner');
      END
    `)
    .run();
  await db
    .prepare(`
      CREATE TRIGGER proof_admin_users_preserve_last_active_owner_delete
      BEFORE DELETE ON admin_users
      WHEN OLD.role = 'owner'
        AND OLD.status = 'active'
        AND (
          SELECT COUNT(*) FROM admin_users
          WHERE role = 'owner' AND status = 'active'
        ) <= 1
      BEGIN
        SELECT RAISE(ABORT, 'cannot delete the final active Owner');
      END
    `)
    .run();
}

async function installCandidateGuards(db) {
  await installAuditImmutability(db);
  await installReplaceGuards(db);
  await installLastOwnerGuard(db);
}

function accountDisableBatch(db, targetId, auditAction = "admin.user_disabled") {
  // The second statement deliberately depends on SQLite changes() from the first.
  // D1 batch ordering and rollback are the behaviours under test.
  return db.batch([
    db
      .prepare(
        "UPDATE admin_users SET status = 'disabled' WHERE id = ? AND status = 'active' AND role = 'editor'",
      )
      .bind(targetId),
    db
      .prepare(`
        INSERT INTO admin_audit_events (
          id, actor_admin_id, actor_issuer, actor_subject,
          action, target_type, target_id, outcome
        )
        SELECT ?, 'owner-1', ?, 'subject-owner-1',
          ?, 'admin_user', ?, 'success'
        WHERE changes() = 1
      `)
      .bind(`audit-${targetId}`, issuer, auditAction, targetId),
  ]);
}

describe("admin D1 audit atomicity and invariant proof — disposable local D1", () => {
  before(() => {
    directory = mkdtempSync(join(tmpdir(), "admin-d1-atomicity-"));
    template = createTemplate();
  });

  afterEach(async () => {
    for (const proxy of [...proxies]) {
      proxies.delete(proxy);
      await proxy.dispose();
    }
  });

  after(() => {
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  test("reports the pinned local D1 toolchain versions", () => {
    const wranglerVersion = execFileSync(process.execPath, [wrangler, "--version"], {
      encoding: "utf8",
      env: { ...localEnv, WRANGLER_SEND_METRICS: "false" },
    }).trim();
    console.log(
      `[D1 proof runtime] node=${process.version} wrangler=${wranglerVersion} sqlite_engine_version=not_exposed_by_local_D1_SQL_api`,
    );
    assert.match(wranglerVersion, /^4\.175\.0\b/);
  });

  test("ordered batch inserts a success audit only when the guarded UPDATE changes one row", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await insertAdmin(db, "target-1", "editor").run();
    await installCandidateGuards(db);

    await accountDisableBatch(db, "target-1");

    const [target] = await all(db, "SELECT status FROM admin_users WHERE id = 'target-1'");
    assert.equal(target.status, "disabled");
    assert.equal(await count(db, "admin_audit_events"), 1);
    const [event] = await all(
      db,
      "SELECT action, outcome, target_id FROM admin_audit_events WHERE id = 'audit-target-1'",
    );
    assert.deepEqual(event, {
      action: "admin.user_disabled",
      outcome: "success",
      target_id: "target-1",
    });
  });

  test("zero-row guarded UPDATE creates no success audit row", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await insertAdmin(db, "target-1", "editor", "disabled").run();
    await installCandidateGuards(db);

    await accountDisableBatch(db, "target-1");

    assert.equal(await count(db, "admin_audit_events"), 0);
    const [target] = await all(db, "SELECT status FROM admin_users WHERE id = 'target-1'");
    assert.equal(target.status, "disabled");
  });

  test("an audit INSERT trigger abort rolls back the preceding account UPDATE", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await insertAdmin(db, "target-1", "editor").run();
    await installCandidateGuards(db);
    await db
      .prepare(`
        CREATE TRIGGER proof_reject_selected_audit_insert
        BEFORE INSERT ON admin_audit_events
        WHEN NEW.action = 'admin.proof_fail'
        BEGIN
          SELECT RAISE(ABORT, 'proof audit insert rejected');
        END
      `)
      .run();

    await assertProofRejects(accountDisableBatch(db, "target-1", "admin.proof_fail"), /proof audit insert rejected/);

    const [target] = await all(db, "SELECT status FROM admin_users WHERE id = 'target-1'");
    assert.equal(target.status, "active");
    assert.equal(await count(db, "admin_audit_events"), 0);
  });

  test("an audit UPDATE trigger abort inside a batch rolls back an earlier account UPDATE", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await insertAdmin(db, "target-1", "editor").run();
    await installCandidateGuards(db);
    await insertAudit(db, "existing-event").run();

    await assertProofRejects(
      db.batch([
        db.prepare("UPDATE admin_users SET status = 'disabled' WHERE id = 'target-1'"),
        db.prepare("UPDATE admin_audit_events SET change_summary = 'tampered' WHERE id = 'existing-event'"),
      ]),
      /proof audit rows are immutable/,
    );

    const [target] = await all(db, "SELECT status FROM admin_users WHERE id = 'target-1'");
    assert.equal(target.status, "active");
    const [event] = await all(
      db,
      "SELECT change_summary FROM admin_audit_events WHERE id = 'existing-event'",
    );
    assert.equal(event.change_summary, null);
  });

  test("database triggers reject every audit UPDATE and DELETE", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await installCandidateGuards(db);
    await insertAudit(db, "immutable-event").run();

    await assertProofRejects(
      db.prepare("UPDATE admin_audit_events SET change_summary = 'changed' WHERE id = 'immutable-event'").run(),
      /proof audit rows are immutable/,
    );
    await assertProofRejects(
      db.prepare("DELETE FROM admin_audit_events WHERE id = 'immutable-event'").run(),
      /proof audit rows are immutable/,
    );
    assert.equal(await count(db, "admin_audit_events"), 1);
  });

  test("denial telemetry is kept outside the immutable admin audit table", async () => {
    const db = await freshDatabase();
    await installCandidateGuards(db);
    await db
      .prepare(`
        CREATE TABLE admin_denial_telemetry (
          id TEXT PRIMARY KEY NOT NULL,
          reason_code TEXT NOT NULL,
          occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        )
      `)
      .run();

    await db
      .prepare("INSERT INTO admin_denial_telemetry (id, reason_code) VALUES (?, ?)")
      .bind("denial-1", "permission_denied")
      .run();

    assert.equal(await count(db, "admin_denial_telemetry"), 1);
    assert.equal(await count(db, "admin_audit_events"), 0);
  });

  test("the final active Owner cannot be demoted, disabled or deleted", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await installCandidateGuards(db);

    await assertProofRejects(
      db.prepare("UPDATE admin_users SET role = 'editor' WHERE id = 'owner-1'").run(),
      /cannot remove the final active Owner/,
    );
    await assertProofRejects(
      db.prepare("UPDATE admin_users SET status = 'disabled' WHERE id = 'owner-1'").run(),
      /cannot remove the final active Owner/,
    );
    await assertProofRejects(
      db.prepare("DELETE FROM admin_users WHERE id = 'owner-1'").run(),
      /cannot delete the final active Owner/,
    );

    const [owner] = await all(
      db,
      "SELECT role, status FROM admin_users WHERE id = 'owner-1'",
    );
    assert.deepEqual(owner, { role: "owner", status: "active" });
  });

  test("UPDATE OR REPLACE cannot NULL the final Owner status and fall back to the disabled default", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await installCandidateGuards(db);

    await assertProofRejects(
      db.prepare("UPDATE OR REPLACE admin_users SET status = NULL WHERE id = 'owner-1'").run(),
      /cannot remove the final active Owner/,
    );

    const [owner] = await all(db, "SELECT role, status FROM admin_users WHERE id = 'owner-1'");
    assert.deepEqual(owner, { role: "owner", status: "active" });
    assert.equal(
      (await all(db, "SELECT COUNT(*) AS total FROM admin_users WHERE role = 'owner' AND status = 'active'"))[0].total,
      1,
    );
  });

  test("competing serialised statements cannot remove both active Owners", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await insertAdmin(db, "owner-2", "owner").run();
    await installCandidateGuards(db);

    const attempts = await Promise.allSettled([
      db.prepare("UPDATE admin_users SET status = 'disabled' WHERE id = 'owner-1'").run(),
      db.prepare("UPDATE admin_users SET role = 'editor' WHERE id = 'owner-2'").run(),
    ]);

    assert.equal(attempts.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(attempts.filter((result) => result.status === "rejected").length, 1);
    const rejectedAttempt = attempts.find((result) => result.status === "rejected");
    assert.match(rejectedAttempt.reason?.message ?? String(rejectedAttempt.reason), /cannot remove the final active Owner/);
    const [remaining] = await all(
      db,
      "SELECT COUNT(*) AS total FROM admin_users WHERE role = 'owner' AND status = 'active'",
    );
    assert.equal(remaining.total, 1);
  });

  test("REPLACE cannot remove an active Owner by id, identity or hidden rowid conflict", async () => {
    for (const conflict of ["id", "identity", "rowid"]) {
      const db = await freshDatabase();
      await insertAdmin(db, "owner-1", "owner").run();
      const [ownerRow] = await all(db, "SELECT rowid FROM admin_users WHERE id = 'owner-1'");
      await installCandidateGuards(db);
      if (conflict === "id") {
        await assertProofRejects(
          db.prepare("INSERT OR REPLACE INTO admin_users (id, identity_issuer, identity_subject, email, role, status) VALUES ('owner-1', ?, 'replacement-subject', 'replacement@example.test', 'editor', 'active')").bind(issuer).run(),
          /proof cannot REPLACE an active Owner/,
        );
      } else if (conflict === "identity") {
        await assertProofRejects(
          db.prepare("INSERT OR REPLACE INTO admin_users (id, identity_issuer, identity_subject, email, role, status) VALUES ('replacement-id', ?, 'subject-owner-1', 'replacement@example.test', 'editor', 'active')").bind(issuer).run(),
          /proof cannot REPLACE an active Owner/,
        );
      } else {
        await assertProofRejects(
          db.prepare("INSERT OR REPLACE INTO admin_users (rowid, id, identity_issuer, identity_subject, email, role, status) VALUES (?, 'replacement-id', ?, 'replacement-subject', 'replacement@example.test', 'editor', 'active')").bind(ownerRow.rowid, issuer).run(),
          /proof cannot REPLACE an active Owner/,
        );
      }
      const [owner] = await all(db, "SELECT id, role, status FROM admin_users WHERE id = 'owner-1'");
      assert.deepEqual(owner, { id: "owner-1", role: "owner", status: "active" });
      assert.equal(await count(db, "admin_users"), 1);
      for (const proxy of [...proxies]) { proxies.delete(proxy); await proxy.dispose(); }
    }
  });

  test("UPDATE OR REPLACE cannot remove an active Owner through id, identity or rowid collision", async () => {
    for (const conflict of ["id", "identity", "rowid"]) {
      const db = await freshDatabase();
      await insertAdmin(db, "owner-1", "owner").run();
      await insertAdmin(db, "editor-1", "editor").run();
      const [ownerRow] = await all(db, "SELECT rowid FROM admin_users WHERE id = 'owner-1'");
      await installCandidateGuards(db);
      let statement;
      let values = [];
      if (conflict === "id") {
        statement = "UPDATE OR REPLACE admin_users SET id = 'owner-1' WHERE id = 'editor-1'";
      } else if (conflict === "identity") {
        statement = "UPDATE OR REPLACE admin_users SET identity_subject = 'subject-owner-1' WHERE id = 'editor-1'";
      } else {
        statement = "UPDATE OR REPLACE admin_users SET rowid = ? WHERE id = 'editor-1'";
        values = [ownerRow.rowid];
      }
      await assertProofRejects(
        db.prepare(statement).bind(...values).run(),
        /proof cannot collide with an active Owner/,
      );
      const rows = await all(db, "SELECT id, role, status FROM admin_users ORDER BY id");
      assert.deepEqual(rows, [
        { id: "editor-1", role: "editor", status: "active" },
        { id: "owner-1", role: "owner", status: "active" },
      ]);
      for (const proxy of [...proxies]) { proxies.delete(proxy); await proxy.dispose(); }
    }
  });

  test("Owner and editor non-conflicting updates remain permitted", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await insertAdmin(db, "editor-1", "editor").run();
    await installCandidateGuards(db);
    await db.prepare("UPDATE admin_users SET email = 'owner-updated@example.test' WHERE id = 'owner-1'").run();
    await db.prepare("UPDATE admin_users SET email = 'editor-updated@example.test' WHERE id = 'editor-1'").run();
    // With no explicit rowid, SQLite may expose NEW.rowid as -1 in BEFORE INSERT.
    // This ordinary insert must remain valid and must not be mistaken for a collision.
    await insertAdmin(db, "editor-2", "editor").run();
    const rows = await all(db, "SELECT id, email FROM admin_users WHERE id <> 'editor-2' ORDER BY id");
    assert.deepEqual(rows, [
      { id: "editor-1", email: "editor-updated@example.test" },
      { id: "owner-1", email: "owner-updated@example.test" },
    ]);
    assert.equal(await count(db, "admin_users"), 3);
  });

  test("REPLACE cannot overwrite an immutable audit event", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await installCandidateGuards(db);
    await insertAudit(db, "immutable-event").run();
    await assertProofRejects(
      db.prepare("INSERT OR REPLACE INTO admin_audit_events (id, action, outcome) VALUES ('immutable-event', 'admin.replaced', 'success')").run(),
      /proof audit rows are immutable/,
    );
    const [event] = await all(db, "SELECT action FROM admin_audit_events WHERE id = 'immutable-event'");
    assert.equal(event.action, "admin.test_event");
  });

  test("a single UPDATE affecting both Owners cannot remove both", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await insertAdmin(db, "owner-2", "owner").run();
    await installCandidateGuards(db);
    await assertProofRejects(
      db.prepare("UPDATE admin_users SET status = 'disabled' WHERE role = 'owner' AND status = 'active'").run(),
      /cannot remove the final active Owner/,
    );
    assert.equal((await all(db, "SELECT COUNT(*) AS total FROM admin_users WHERE role = 'owner' AND status = 'active'"))[0].total, 2);
  });

  test("a batch demoting both Owners rolls back and preserves both", async () => {
    const db = await freshDatabase();
    await insertAdmin(db, "owner-1", "owner").run();
    await insertAdmin(db, "owner-2", "owner").run();
    await installCandidateGuards(db);
    await assertProofRejects(
      db.batch([
        db.prepare("UPDATE admin_users SET status = 'disabled' WHERE id = 'owner-1'"),
        db.prepare("UPDATE admin_users SET status = 'disabled' WHERE id = 'owner-2'"),
      ]),
      /cannot remove the final active Owner/,
    );
    assert.equal((await all(db, "SELECT COUNT(*) AS total FROM admin_users WHERE role = 'owner' AND status = 'active'"))[0].total, 2);
  });

});
