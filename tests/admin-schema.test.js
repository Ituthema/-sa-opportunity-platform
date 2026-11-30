// Runs the migration chain against a disposable LOCAL D1 database.
// Nothing here reads the repository's .wrangler state or contacts remote D1.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { getPlatformProxy } from "wrangler";

const root = process.cwd();
const wrangler = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const databaseName = "admin-schema-test";

const issuer = "https://example.cloudflareaccess.com";
const asciiWhitespace = [
  ["tab", "\t"],
  ["line feed", "\n"],
  ["vertical tab", "\v"],
  ["form feed", "\f"],
  ["carriage return", "\r"],
  ["space", " "],
];

let directory;
let proxy;
let db;
let secondApplyOutput;
let rowsAfterMigration;

function applyMigrations() {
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
      join(directory, "wrangler.jsonc"),
      "--persist-to",
      join(directory, "state"),
    ],
    {
      cwd: directory,
      encoding: "utf8",
      env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
    },
  );
  const output = `${result.stdout}\n${result.stderr}`;
  assert.equal(result.status, 0, output);
  return output;
}

async function all(sql, ...values) {
  const { results } = await db.prepare(sql).bind(...values).all();
  return results;
}

async function count(table) {
  const [row] = await all(`SELECT COUNT(*) AS total FROM ${table}`);
  return row.total;
}

// Column names and SQL expressions are test constants. Values are always bound.
function insert(table, row, expressions = {}) {
  const columns = Object.keys(row);
  const placeholders = columns.map((column) => expressions[column] ?? "?");
  return db
    .prepare(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders.join(", ")})`,
    )
    .bind(...columns.map((column) => row[column]));
}

function admin(overrides = {}) {
  return {
    id: "admin-1",
    identity_issuer: issuer,
    identity_subject: "synthetic-subject-1",
    email: "owner@example.test",
    role: "owner",
    ...overrides,
  };
}

function audit(overrides = {}) {
  return {
    id: "audit-1",
    actor_issuer: issuer,
    actor_subject: "synthetic-subject-1",
    // Neutral action: migration 0003 makes successful admin.bootstrap_completed events unique and permanent.
    action: "admin.test_event",
    target_type: "admin_user",
    target_id: "admin-1",
    outcome: "success",
    ...overrides,
  };
}

const insertAdmin = (overrides, expressions) =>
  insert("admin_users", admin(overrides), expressions).run();
const insertAudit = (overrides, expressions) =>
  insert("admin_audit_events", audit(overrides), expressions).run();

async function reset() {
  await db.batch([
    db.prepare("UPDATE admin_users SET provisioned_by_admin_id = NULL"),
    db.prepare("DELETE FROM admin_audit_events"),
    db.prepare("DELETE FROM admin_users"),
  ]);
}

describe("Stage 4B admin schema on disposable local D1", () => {
  before(async () => {
    directory = mkdtempSync(join(tmpdir(), "admin-schema-d1-"));
    cpSync(resolve(root, "migrations"), join(directory, "migrations"), {
      recursive: true,
    });
    writeFileSync(
      join(directory, "wrangler.jsonc"),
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

    applyMigrations();
    secondApplyOutput = applyMigrations();

    proxy = await getPlatformProxy({
      configPath: join(directory, "wrangler.jsonc"),
      persist: { path: join(directory, "state", "v3") },
      remoteBindings: false,
      envFiles: [],
    });
    db = proxy.env.DB;

    rowsAfterMigration = {
      admin_users: await count("admin_users"),
      admin_audit_events: await count("admin_audit_events"),
    };
  });

  after(async () => {
    await proxy?.dispose();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  beforeEach(reset);

  describe("migration chain", () => {
    test("applies in order and has nothing pending on a second run", async () => {
      const applied = await all("SELECT name FROM d1_migrations ORDER BY id");
      assert.deepEqual(
        applied.map((row) => row.name),
        [
          "0001_initial_opportunities.sql",
          "0002_admin_users_and_audit_events.sql",
          "0003_bootstrap_completion_guard.sql",
          "0004_admin_audit_events_without_rowid.sql",
        ],
      );
      assert.match(secondApplyOutput, /No migrations to apply/);
    });

    test("seeds no administrators or audit events", () => {
      assert.deepEqual(rowsAfterMigration, {
        admin_users: 0,
        admin_audit_events: 0,
      });
    });

    test("preserves the opportunities table and its indexes", async () => {
      const rows = await all(
        "SELECT type, name FROM sqlite_master WHERE tbl_name = 'opportunities' AND sql IS NOT NULL ORDER BY name",
      );
      assert.deepEqual(
        rows.map((row) => `${row.type}:${row.name}`),
        [
          "index:idx_opportunities_status_category_closing_date",
          "index:idx_opportunities_status_closing_date",
          "index:idx_opportunities_status_province_closing_date",
          "table:opportunities",
        ],
      );
    });
  });

  describe("indexes and query plans", () => {
    const cases = [
      {
        index: "idx_admin_users_status_role",
        columns: ["status", "role"],
        sql: "SELECT * FROM admin_users WHERE status = ? AND role = ?",
        values: ["active", "owner"],
      },
      {
        index: "idx_admin_audit_events_occurred_at",
        columns: ["occurred_at"],
        sql: "SELECT * FROM admin_audit_events WHERE occurred_at >= ? ORDER BY occurred_at DESC",
        values: ["2026-01-01T00:00:00.000Z"],
      },
      {
        index: "idx_admin_audit_events_actor_time",
        columns: ["actor_admin_id", "occurred_at"],
        sql: "SELECT * FROM admin_audit_events WHERE actor_admin_id = ? ORDER BY occurred_at DESC",
        values: ["admin-1"],
      },
      {
        index: "idx_admin_audit_events_target_time",
        columns: ["target_type", "target_id", "occurred_at"],
        sql: "SELECT * FROM admin_audit_events WHERE target_type = ? AND target_id = ? ORDER BY occurred_at DESC",
        values: ["admin_user", "admin-1"],
      },
    ];

    for (const { index, columns, sql, values } of cases) {
      test(`${index} covers its columns and serves its query`, async () => {
        const indexed = await all(`PRAGMA index_info(${index})`);
        assert.deepEqual(
          indexed.map((row) => row.name),
          columns,
        );

        const plan = (await all(`EXPLAIN QUERY PLAN ${sql}`, ...values))
          .map((row) => row.detail)
          .join("\n");
        assert.match(plan, new RegExp(`USING (COVERING )?INDEX ${index}\\b`));
        assert.doesNotMatch(plan, /TEMP B-TREE/);
      });
    }
  });

  describe("bounded text columns", () => {
    const columns = [
      { insertRow: insertAdmin, table: "admin_users", column: "id", max: 128 },
      { insertRow: insertAdmin, table: "admin_users", column: "identity_issuer", max: 512 },
      { insertRow: insertAdmin, table: "admin_users", column: "identity_subject", max: 255 },
      { insertRow: insertAdmin, table: "admin_users", column: "email", max: 254 },
      { insertRow: insertAudit, table: "admin_audit_events", column: "id", max: 128 },
      { insertRow: insertAudit, table: "admin_audit_events", column: "actor_issuer", max: 512 },
      { insertRow: insertAudit, table: "admin_audit_events", column: "actor_subject", max: 255 },
      { insertRow: insertAudit, table: "admin_audit_events", column: "action", max: 80 },
      { insertRow: insertAudit, table: "admin_audit_events", column: "target_type", max: 80, optional: true },
      { insertRow: insertAudit, table: "admin_audit_events", column: "target_id", max: 128, optional: true },
      { insertRow: insertAudit, table: "admin_audit_events", column: "request_id", max: 128, optional: true },
    ];

    for (const { insertRow, table, column, max, optional } of columns) {
      describe(`${table}.${column}`, () => {
        const rejects = async (value, expression) => {
          await assert.rejects(
            insertRow(
              { [column]: value },
              expression ? { [column]: expression } : {},
            ),
            /CHECK constraint failed/,
          );
          assert.equal(await count(table), 0);
        };

        test(`accepts exactly ${max} characters`, async () => {
          await insertRow({ [column]: "x".repeat(max) });
          const [row] = await all(`SELECT length(${column}) AS size FROM ${table}`);
          assert.equal(row.size, max);
        });

        test("rejects values over the limit, including padding", async () => {
          await rejects("x".repeat(max + 1));
          await rejects(`${" ".repeat(max)}x`);
          await rejects(`x${" ".repeat(max)}`);
        });

        test("rejects empty and whitespace-only values", async () => {
          await rejects("");
          for (const [, character] of asciiWhitespace) {
            await rejects(character);
          }
          await rejects(asciiWhitespace.map(([, character]) => character).join(""));
        });

        test("rejects BLOB storage", async () => {
          await rejects("synthetic", "CAST(? AS BLOB)");
        });

        test("rejects embedded NUL characters", async () => {
          await rejects("synthetic", "? || char(0) || 'hidden'");
        });

        if (optional) {
          test("accepts NULL", async () => {
            await insertRow({ [column]: null });
            assert.equal(await count(table), 1);
          });
        }
      });
    }
  });

  describe("admin_audit_events.change_summary", () => {
    test("accepts NULL, empty text and exactly 4096 characters", async () => {
      await insertAudit({ id: "null", change_summary: null });
      await insertAudit({ id: "empty", change_summary: "" });
      await insertAudit({ id: "maximum", change_summary: "x".repeat(4096) });
      assert.equal(await count("admin_audit_events"), 3);
    });

    test("rejects 4097 characters, BLOB storage and embedded NUL", async () => {
      const invalid = [
        ["x".repeat(4097)],
        ["synthetic", "CAST(? AS BLOB)"],
        ["synthetic", "? || char(0) || 'hidden'"],
      ];
      for (const [value, expression] of invalid) {
        await assert.rejects(
          insertAudit(
            { change_summary: value },
            expression ? { change_summary: expression } : {},
          ),
          /CHECK constraint failed/,
        );
      }
      assert.equal(await count("admin_audit_events"), 0);
    });
  });

  describe("accounts and audit rules", () => {
    test("defaults new accounts to disabled and records timestamps", async () => {
      await insertAdmin();
      await insertAudit();
      const [account] = await all("SELECT * FROM admin_users");
      const [event] = await all("SELECT * FROM admin_audit_events");
      const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
      assert.equal(account.status, "disabled");
      assert.match(account.created_at, timestamp);
      assert.match(account.updated_at, timestamp);
      assert.match(event.occurred_at, timestamp);
    });

    test("accepts only the defined roles, statuses and outcomes", async () => {
      for (const role of ["owner", "editor", "reviewer"]) {
        await insertAdmin({ id: role, identity_subject: role, role });
      }
      await insertAdmin({ id: "active", identity_subject: "active", status: "active" });
      for (const outcome of ["success", "denied", "failure"]) {
        await insertAudit({ id: outcome, outcome });
      }

      await assert.rejects(insertAdmin({ role: "superuser" }), /CHECK constraint failed/);
      await assert.rejects(insertAdmin({ status: "pending" }), /CHECK constraint failed/);
      await assert.rejects(insertAudit({ outcome: "maybe" }), /CHECK constraint failed/);
    });

    test("makes issuer plus subject unique, but not subject or email alone", async () => {
      await insertAdmin();
      await assert.rejects(
        insertAdmin({ id: "admin-2", email: "different@example.test" }),
        /UNIQUE constraint failed/,
      );
      await insertAdmin({
        id: "admin-3",
        identity_issuer: "https://another.cloudflareaccess.com",
      });
      assert.equal(await count("admin_users"), 2);
    });

    test("requires actor issuer and subject together", async () => {
      await assert.rejects(
        insertAudit({ actor_issuer: null }),
        /CHECK constraint failed/,
      );
      await assert.rejects(
        insertAudit({ actor_subject: null }),
        /CHECK constraint failed/,
      );
      await insertAudit({ actor_issuer: null, actor_subject: null });
      assert.equal(await count("admin_audit_events"), 1);
    });
  });

  describe("administrator references", () => {
    test("rejects a provisioner or audit actor that does not exist", async () => {
      await assert.rejects(
        insertAdmin({ provisioned_by_admin_id: "does-not-exist" }),
        /FOREIGN KEY constraint failed/,
      );
      await assert.rejects(
        insertAudit({ actor_admin_id: "does-not-exist" }),
        /FOREIGN KEY constraint failed/,
      );
    });

    // Each rule is tested alone so that one foreign key cannot hide the other.
    const references = {
      provisioning: () =>
        insertAdmin({
          id: "admin-2",
          identity_subject: "synthetic-subject-2",
          role: "editor",
          provisioned_by_admin_id: "admin-1",
        }),
      "audit history": () => insertAudit({ actor_admin_id: "admin-1" }),
    };

    for (const [name, createReference] of Object.entries(references)) {
      test(`blocks deleting or re-keying an admin referenced only by ${name}`, async () => {
        await insertAdmin();
        await createReference();

        await assert.rejects(
          db.prepare("DELETE FROM admin_users WHERE id = ?").bind("admin-1").run(),
          /FOREIGN KEY constraint failed/,
        );
        await assert.rejects(
          db
            .prepare("UPDATE admin_users SET id = ? WHERE id = ?")
            .bind("admin-renamed", "admin-1")
            .run(),
          /FOREIGN KEY constraint failed/,
        );

        const rows = await all("SELECT id FROM admin_users WHERE id = ?", "admin-1");
        assert.equal(rows.length, 1);
      });
    }
  });

  describe("account change and audit event in one batch", () => {
    const activate = () =>
      db.prepare("UPDATE admin_users SET status = 'active' WHERE id = ?").bind("admin-1");
    const status = async () =>
      (await all("SELECT status FROM admin_users WHERE id = ?", "admin-1"))[0].status;

    test("commits both statements together", async () => {
      await insertAdmin();
      await db.batch([activate(), insert("admin_audit_events", audit())]);
      assert.equal(await status(), "active");
      assert.equal(await count("admin_audit_events"), 1);
    });

    test("keeps neither change when the audit insert fails", async () => {
      await insertAdmin();
      await assert.rejects(
        db.batch([
          activate(),
          insert("admin_audit_events", audit({ outcome: "not-an-outcome" })),
        ]),
        /CHECK constraint failed/,
      );
      assert.equal(await status(), "disabled");
      assert.equal(await count("admin_audit_events"), 0);
    });
  });
});
