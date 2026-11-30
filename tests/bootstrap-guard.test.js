// Stage 4B: one-time first-Owner completion guard (migrations 0003–0004).
// Every test runs against a disposable LOCAL D1 database copied from a migrated
// template. Nothing here reads the repository's .wrangler state or contacts
// remote D1. All identities and values are synthetic.
//
// The statements below are raw SQL on purpose: the guard must hold even when no
// application code performs a pre-check, so the database itself is what is tested.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, afterEach, before, describe, test } from "node:test";
import { getPlatformProxy } from "wrangler";

const root = process.cwd();
const wrangler = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const databaseName = "bootstrap-guard-test";
const issuer = "https://example.cloudflareaccess.com";

const COMPLETED = "admin.bootstrap_completed";
// Complete error messages from the pinned local D1 runtime (Wrangler 4.161.0).
const d1Error = (detail, extended) => ({
  message: `D1_ERROR: ${detail}: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_${extended})`,
});
const ALREADY = d1Error("bootstrap already completed", "TRIGGER");
const PERMANENT = d1Error("bootstrap completion event is permanent", "TRIGGER");
const NOT_OWNER = d1Error(
  "bootstrap completion event must identify an active Owner",
  "TRIGGER",
);
const sqliteError = (detail) => ({ message: `D1_ERROR: ${detail}: SQLITE_ERROR` });
const noRowidSelect = (column) => sqliteError(`no such column: ${column} at offset 7`);
const noRowidUpdate = (column) => sqliteError(`no such column: ${column}`);
const noRowidInsert = (column) =>
  sqliteError(`table admin_audit_events has no column named ${column}`);

const guardMigration = "0004_admin_audit_events_without_rowid.sql";
const priorMigrations = [
  "0001_initial_opportunities.sql",
  "0002_admin_users_and_audit_events.sql",
  "0003_bootstrap_completion_guard.sql",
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

function createProject(name, migrationFiles) {
  const project = join(directory, name);
  mkdirSync(join(project, "migrations"), { recursive: true });
  for (const file of migrationFiles) {
    cpSync(
      resolve(root, "migrations", file),
      join(project, "migrations", file),
    );
  }
  writeConfig(project);
  return project;
}

function applyMigrations(project) {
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
      env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
    },
  );
  const output = `${result.stdout}\n${result.stderr}`;
  assert.equal(result.status, 0, output);
  return output;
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

async function close(proxy) {
  proxies.delete(proxy);
  await proxy.dispose();
}

// A new database for every test: the completion event is permanent by design,
// so tests cannot clean up after themselves with DELETE.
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

const markers = (db) =>
  all(
    db,
    "SELECT id, action, outcome FROM admin_audit_events WHERE action = ? AND outcome = 'success'",
    COMPLETED,
  );

// `verb` is always a test constant ("INSERT" or "INSERT OR REPLACE"); values are bound.
const ownerInsert = (db, id, verb = "INSERT") =>
  db
    .prepare(
      `${verb} INTO admin_users (id, identity_issuer, identity_subject, email, role, status) VALUES (?, ?, ?, ?, 'owner', 'active')`,
    )
    .bind(id, issuer, `subject-${id}`, `${id}@example.test`);

const eventInsert = (
  db,
  id,
  { action = COMPLETED, outcome = "success", actor = null, verb = "INSERT" } = {},
) =>
  db
    .prepare(
      `${verb} INTO admin_audit_events (id, actor_admin_id, actor_issuer, actor_subject, action, target_type, target_id, outcome) VALUES (?, ?, ?, ?, ?, 'admin_user', ?, ?)`,
    )
    .bind(
      id,
      actor,
      actor ? issuer : null,
      actor ? `subject-${actor}` : null,
      action,
      actor,
      outcome,
    );

// The bootstrap shape the Stage 4B design requires: Owner and completion event in one batch.
const bootstrap = (db, id, verb = "INSERT") =>
  db.batch([
    ownerInsert(db, id, verb),
    eventInsert(db, `event-${id}`, { actor: id, verb }),
  ]);

describe("Stage 4B bootstrap completion guard on disposable local D1", () => {
  before(async () => {
    directory = mkdtempSync(join(tmpdir(), "bootstrap-guard-d1-"));
    const files = readdirSync(resolve(root, "migrations"))
      .filter((file) => file.endsWith(".sql"))
      .sort();
    template = createProject("template", files);
    applyMigrations(template);
  });

  afterEach(async () => {
    for (const proxy of [...proxies]) await close(proxy);
  });

  after(() => {
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  describe("migration 0004", () => {
    test("is recorded once and leaves nothing pending on a second run", async () => {
      const db = await freshDatabase();
      const applied = await all(db, "SELECT name FROM d1_migrations ORDER BY id");
      assert.equal(applied.at(-1).name, guardMigration);
      assert.match(applyMigrations(template), /No migrations to apply/);
    });

    test("creates no administrators or audit events", async () => {
      const db = await freshDatabase();
      assert.equal(await count(db, "admin_users"), 0);
      assert.equal(await count(db, "admin_audit_events"), 0);
    });

    test("creates the success-scoped unique index, a WITHOUT ROWID table and five triggers", async () => {
      const db = await freshDatabase();
      const indexes = await all(db, "PRAGMA index_list(admin_audit_events)");
      const guard = indexes.find(
        (row) => row.name === "uq_admin_audit_bootstrap_completed",
      );
      assert.ok(guard, "unique index is missing");
      assert.equal(guard.unique, 1);
      assert.equal(guard.partial, 1);
      const columns = await all(
        db,
        "PRAGMA index_info(uq_admin_audit_bootstrap_completed)",
      );
      assert.deepEqual(
        columns.map((row) => row.name),
        ["action"],
      );

      const [table] = await all(
        db,
        "SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = 'admin_audit_events'",
      );
      assert.match(table.sql, /WITHOUT ROWID\s*$/i);
      for (const column of ["rowid", "_rowid_", "oid"]) {
        await assert.rejects(
          all(db, `SELECT ${column} FROM admin_audit_events`),
          noRowidSelect(column),
        );
      }

      const triggers = await all(
        db,
        "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'admin_audit_events' ORDER BY name",
      );
      assert.deepEqual(
        triggers.map((row) => row.name),
        [
          "trg_admin_audit_bootstrap_completed_no_delete",
          "trg_admin_audit_bootstrap_completed_no_replace",
          "trg_admin_audit_bootstrap_completed_no_update",
          "trg_admin_audit_bootstrap_completed_once",
          "trg_admin_audit_bootstrap_completed_requires_owner",
        ],
      );
    });

    test("upgrades an existing 0001-0003 database and preserves its audit rows", async () => {
      const project = createProject("upgrade", priorMigrations);
      applyMigrations(project);

      const legacy = (await open(project)).env.DB;
      await ownerInsert(legacy, "legacy-owner").run();
      await eventInsert(legacy, "legacy-denied", {
        action: COMPLETED,
        outcome: "denied",
        actor: "legacy-owner",
      }).run();
      await eventInsert(legacy, "legacy-other", {
        action: "admin.user_disabled",
        actor: "legacy-owner",
      }).run();
      const preservedBefore = await all(
        legacy,
        "SELECT id, actor_admin_id, actor_issuer, actor_subject, action, target_type, target_id, occurred_at, request_id, change_summary, outcome FROM admin_audit_events ORDER BY id",
      );
      for (const proxy of [...proxies]) await close(proxy);

      cpSync(
        resolve(root, "migrations", guardMigration),
        join(project, "migrations", guardMigration),
      );
      applyMigrations(project);

      const db = (await open(project)).env.DB;
      const preservedAfter = await all(
        db,
        "SELECT id, actor_admin_id, actor_issuer, actor_subject, action, target_type, target_id, occurred_at, request_id, change_summary, outcome FROM admin_audit_events ORDER BY id",
      );
      assert.deepEqual(preservedAfter, preservedBefore);
      const [rebuiltTable] = await all(
        db,
        "SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = 'admin_audit_events'",
      );
      assert.match(rebuiltTable.sql, /WITHOUT ROWID\s*$/i);
      const applied = await all(db, "SELECT name FROM d1_migrations ORDER BY id");
      assert.deepEqual(
        applied.map((row) => row.name),
        [...priorMigrations, guardMigration],
      );
      assert.equal(await count(db, "admin_users"), 1);
      assert.equal(await count(db, "admin_audit_events"), 2);
      assert.equal((await markers(db)).length, 0);

      await bootstrap(db, "first");
      assert.equal((await markers(db)).length, 1);
    });
  });

  describe("one-time completion", () => {
    test("allows the first bootstrap batch", async () => {
      const db = await freshDatabase();
      await bootstrap(db, "first");
      assert.equal(await count(db, "admin_users"), 1);
      assert.deepEqual(await markers(db), [
        { id: "event-first", action: COMPLETED, outcome: "success" },
      ]);
    });

    test("rejects a second bootstrap and rolls the whole batch back", async () => {
      const db = await freshDatabase();
      await bootstrap(db, "first");
      await assert.rejects(bootstrap(db, "second"), ALREADY);
      assert.equal(await count(db, "admin_users"), 1);
      assert.equal(await count(db, "admin_audit_events"), 1);
      assert.deepEqual(
        await all(db, "SELECT id FROM admin_users WHERE id = 'second'"),
        [],
      );
    });

    test("rejects a second bootstrap written with INSERT OR REPLACE", async () => {
      const db = await freshDatabase();
      await bootstrap(db, "first");
      await assert.rejects(bootstrap(db, "second", "INSERT OR REPLACE"), ALREADY);
      assert.equal(await count(db, "admin_users"), 1);
      assert.deepEqual(
        (await markers(db)).map((row) => row.id),
        ["event-first"],
      );
    });

    test("stays closed after the first Owner is disabled", async () => {
      const db = await freshDatabase();
      await bootstrap(db, "first");
      await db
        .prepare("UPDATE admin_users SET status = 'disabled' WHERE id = ?")
        .bind("first")
        .run();
      await assert.rejects(bootstrap(db, "second"), ALREADY);
      assert.equal(await count(db, "admin_users"), 1);
    });

    test("rejects a standalone second completion event", async () => {
      const db = await freshDatabase();
      await bootstrap(db, "first");
      await ownerInsert(db, "second").run();
      await assert.rejects(
        eventInsert(db, "event-second", { actor: "second" }).run(),
        ALREADY,
      );
      assert.equal((await markers(db)).length, 1);
    });

    test("lets exactly one of many concurrent bootstrap attempts commit", async () => {
      const db = await freshDatabase();
      const settled = await Promise.allSettled(
        Array.from({ length: 20 }, (_, index) => bootstrap(db, `racer-${index}`)),
      );
      const rejected = settled.filter((result) => result.status === "rejected");
      assert.equal(settled.length - rejected.length, 1);
      for (const result of rejected) {
        assert.equal(result.reason.message, ALREADY.message);
      }
      assert.equal(await count(db, "admin_users"), 1);
      assert.equal(await count(db, "admin_audit_events"), 1);
      assert.equal((await markers(db)).length, 1);
    });

    test("is not consumed by denied or failure events that reuse the action", async () => {
      const db = await freshDatabase();
      await eventInsert(db, "denied-first", { outcome: "denied" }).run();
      await eventInsert(db, "failure-first", { outcome: "failure" }).run();
      await bootstrap(db, "first");
      assert.equal(await count(db, "admin_audit_events"), 3);
      assert.deepEqual(
        (await markers(db)).map((row) => row.id),
        ["event-first"],
      );
    });

    test("keeps no Owner when the completion event is invalid, then allows a retry", async () => {
      const db = await freshDatabase();
      await assert.rejects(
        db.batch([
          ownerInsert(db, "first"),
          eventInsert(db, "event-first", { actor: "first", outcome: "bogus" }),
        ]),
        d1Error(
          "CHECK constraint failed: outcome IN ('success', 'denied', 'failure')",
          "CHECK",
        ),
      );
      assert.equal(await count(db, "admin_users"), 0);
      assert.equal(await count(db, "admin_audit_events"), 0);
      await bootstrap(db, "first");
      assert.equal((await markers(db)).length, 1);
    });
  });

  describe("first completion event attribution", () => {
    const columns = {
      id: "event-first",
      actor_admin_id: "first",
      actor_issuer: issuer,
      actor_subject: "subject-first",
      action: COMPLETED,
      target_type: "admin_user",
      target_id: "first",
      outcome: "success",
    };
    const rawEvent = (db, overrides = {}) => {
      const row = { ...columns, ...overrides };
      const names = Object.keys(row);
      return db
        .prepare(
          `INSERT INTO admin_audit_events (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`,
        )
        .bind(...Object.values(row));
    };

    test("rejects an actorless first completion event without consuming the guard", async () => {
      const db = await freshDatabase();
      await assert.rejects(eventInsert(db, "stray").run(), NOT_OWNER);
      assert.equal(await count(db, "admin_audit_events"), 0);
      await bootstrap(db, "first");
      assert.equal((await markers(db)).length, 1);
    });

    for (const [name, overrides] of [
      ["no actor id", { actor_admin_id: null }],
      ["no actor identity", { actor_issuer: null, actor_subject: null }],
      ["another issuer", { actor_issuer: "https://other.example.test" }],
      ["another subject", { actor_subject: "subject-other" }],
      ["no target", { target_id: null }],
      ["another target", { target_id: "other" }],
      ["no target type", { target_type: null }],
      ["another target type", { target_type: "opportunity" }],
    ]) {
      test(`rejects a first completion event with ${name}`, async () => {
        const db = await freshDatabase();
        await ownerInsert(db, "first").run();
        await assert.rejects(rawEvent(db, overrides).run(), NOT_OWNER);
        assert.equal((await markers(db)).length, 0);
      });
    }

    for (const [name, change] of [
      ["is not an Owner", "role = 'editor'"],
      ["is disabled", "status = 'disabled'"],
    ]) {
      test(`rejects a first completion event whose actor ${name}`, async () => {
        const db = await freshDatabase();
        await ownerInsert(db, "first").run();
        await db.prepare(`UPDATE admin_users SET ${change} WHERE id = 'first'`).run();
        await assert.rejects(rawEvent(db).run(), NOT_OWNER);
        assert.equal((await markers(db)).length, 0);
      });
    }

    test("persists no completion event when the Owner insert fails", async () => {
      const db = await freshDatabase();
      await db
        .prepare(
          "INSERT INTO admin_users (id, identity_issuer, identity_subject, email, role) VALUES ('existing', ?, 'subject-first', 'existing@example.test', 'editor')",
        )
        .bind(issuer)
        .run();
      await assert.rejects(
        bootstrap(db, "first"),
        d1Error(
          "UNIQUE constraint failed: admin_users.identity_issuer, admin_users.identity_subject",
          "UNIQUE",
        ),
      );
      assert.equal(await count(db, "admin_users"), 1);
      assert.equal(await count(db, "admin_audit_events"), 0);
    });
  });

  describe("completion event protection", () => {
    async function bootstrapped() {
      const db = await freshDatabase();
      await bootstrap(db, "first");
      return db;
    }
    const intact = async (db) =>
      assert.deepEqual(await markers(db), [
        { id: "event-first", action: COMPLETED, outcome: "success" },
      ]);

    test("rejects UPDATE, including changing its action or outcome", async () => {
      const db = await bootstrapped();
      for (const sql of [
        "UPDATE admin_audit_events SET change_summary = 'edited' WHERE id = 'event-first'",
        "UPDATE admin_audit_events SET action = 'admin.other' WHERE id = 'event-first'",
        "UPDATE admin_audit_events SET outcome = 'failure' WHERE id = 'event-first'",
      ]) {
        await assert.rejects(db.prepare(sql).run(), PERMANENT);
      }
      await intact(db);
    });

    test("rejects DELETE, including a bulk delete of all audit events", async () => {
      const db = await bootstrapped();
      await assert.rejects(
        db.prepare("DELETE FROM admin_audit_events WHERE id = 'event-first'").run(),
        PERMANENT,
      );
      await assert.rejects(
        db.prepare("DELETE FROM admin_audit_events").run(),
        PERMANENT,
      );
      await intact(db);
    });

    test("rejects INSERT OR REPLACE that reuses its id with another action", async () => {
      const db = await bootstrapped();
      await assert.rejects(
        eventInsert(db, "event-first", {
          action: "admin.other",
          verb: "INSERT OR REPLACE",
        }).run(),
        PERMANENT,
      );
      await intact(db);
    });

    test("rejects UPDATE OR REPLACE that re-keys another event onto its id", async () => {
      const db = await bootstrapped();
      await eventInsert(db, "other", {
        action: "admin.user_disabled",
        actor: "first",
      }).run();
      await assert.rejects(
        db
          .prepare(
            "UPDATE OR REPLACE admin_audit_events SET id = 'event-first' WHERE id = 'other'",
          )
          .run(),
        PERMANENT,
      );
      assert.equal(await count(db, "admin_audit_events"), 2);
      await intact(db);
    });

    for (const column of ["rowid", "_rowid_", "oid"]) {
      test(`rejects INSERT OR REPLACE through unavailable ${column} alias`, async () => {
        const db = await bootstrapped();
        await assert.rejects(
          async () =>
            db
              .prepare(
                `INSERT OR REPLACE INTO admin_audit_events (${column}, id, action, outcome) VALUES (1, 'intruder', 'admin.other', 'success')`,
              )
              .run(),
          noRowidInsert(column),
        );
        await intact(db);
        await assert.rejects(bootstrap(db, "second"), ALREADY);
      });

      test(`rejects UPDATE OR REPLACE through unavailable ${column} alias`, async () => {
        const db = await bootstrapped();
        await assert.rejects(
          async () =>
            db
              .prepare(`UPDATE OR REPLACE admin_audit_events SET ${column} = 1 WHERE id = 'event-first'`)
              .run(),
          noRowidUpdate(column),
        );
        await intact(db);
      });
    }

    test("rejects promoting another event into a completion event", async () => {
      const db = await freshDatabase();
      await eventInsert(db, "candidate", { outcome: "denied" }).run();
      await assert.rejects(
        db
          .prepare(
            "UPDATE admin_audit_events SET outcome = 'success' WHERE id = 'candidate'",
          )
          .run(),
        PERMANENT,
      );
      assert.equal((await markers(db)).length, 0);
    });

    test("leaves unrelated and non-success events editable and deletable", async () => {
      const db = await bootstrapped();
      await eventInsert(db, "unrelated", {
        action: "admin.user_disabled",
        actor: "first",
      }).run();
      await eventInsert(db, "denied", { outcome: "denied" }).run();

      await db
        .prepare(
          "UPDATE admin_audit_events SET change_summary = 'ok' WHERE id IN ('unrelated', 'denied')",
        )
        .run();
      await db
        .prepare("DELETE FROM admin_audit_events WHERE id IN ('unrelated', 'denied')")
        .run();
      assert.equal(await count(db, "admin_audit_events"), 1);
      await intact(db);
    });
  });
});
