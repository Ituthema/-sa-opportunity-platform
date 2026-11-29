// Evidence script for docs/STAGE_4B_BOOTSTRAP_GUARD_FEASIBILITY.md.
// Run from the repository root:  node docs/evidence/stage-4b-bootstrap-guard-probe.mjs
// Uses disposable LOCAL D1 databases and synthetic identities only.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { generateKeyPair, SignJWT } from "jose";
import { getPlatformProxy } from "wrangler";
import { verifyCloudflareAccessRequest } from "../../src/lib/auth/cloudflare-access-jwt.js";

const root = process.cwd();
const work = mkdtempSync(join(tmpdir(), "bootstrap-guard-"));
const issuer = "https://example.cloudflareaccess.com";
const completed = "admin.bootstrap_completed";

const singletonTable = `
CREATE TABLE admin_bootstrap (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  owner_admin_id TEXT NOT NULL
    REFERENCES admin_users(id) ON UPDATE RESTRICT ON DELETE RESTRICT
);`;
const firstOwnerIndex = `
CREATE UNIQUE INDEX uq_admin_users_first_owner
  ON admin_users ((provisioned_by_admin_id IS NULL))
  WHERE provisioned_by_admin_id IS NULL;`;

const variants = {
  A: `CREATE UNIQUE INDEX uq_bootstrap_event ON admin_audit_events (action)
  WHERE action = '${completed}';`,
  B: `CREATE UNIQUE INDEX uq_bootstrap_event ON admin_audit_events (action)
  WHERE action = '${completed}' AND outcome = 'success';`,
  C: firstOwnerIndex,
  D: singletonTable,
  E: `${singletonTable}
CREATE TRIGGER admin_bootstrap_once BEFORE INSERT ON admin_bootstrap
WHEN EXISTS (SELECT 1 FROM admin_bootstrap)
BEGIN SELECT RAISE(ABORT, 'bootstrap already completed'); END;
CREATE TRIGGER admin_bootstrap_no_update BEFORE UPDATE ON admin_bootstrap
BEGIN SELECT RAISE(ABORT, 'bootstrap record is permanent'); END;
CREATE TRIGGER admin_bootstrap_no_delete BEFORE DELETE ON admin_bootstrap
BEGIN SELECT RAISE(ABORT, 'bootstrap record is permanent'); END;`,
};
const usesTable = (name) => name === "D" || name === "E";

function prepareTemplate(name) {
  const directory = join(work, name);
  mkdirSync(directory);
  cpSync(resolve(root, "migrations"), join(directory, "migrations"), { recursive: true });
  writeFileSync(join(directory, "migrations", "0099_probe_guard.sql"), variants[name]);
  writeFileSync(
    join(directory, "wrangler.jsonc"),
    JSON.stringify({
      name: "bootstrap-probe",
      compatibility_date: "2026-11-14",
      d1_databases: [{
        binding: "DB",
        database_name: "bootstrap-probe",
        database_id: "00000000-0000-0000-0000-000000000000",
        migrations_dir: "migrations",
      }],
    }),
  );
  const result = spawnSync(
    process.execPath,
    [resolve(root, "node_modules/wrangler/bin/wrangler.js"), "d1", "migrations", "apply",
      "bootstrap-probe", "--local", "--config", join(directory, "wrangler.jsonc"),
      "--persist-to", join(directory, "template")],
    { cwd: directory, encoding: "utf8",
      env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" } },
  );
  if (result.status !== 0) throw new Error(`${name}: ${result.stdout}${result.stderr}`);
}

let runs = 0;
async function withFreshDatabase(name, callback) {
  const directory = join(work, name);
  const state = join(directory, `run-${runs += 1}`);
  cpSync(join(directory, "template"), state, { recursive: true });
  const proxy = await getPlatformProxy({
    configPath: join(directory, "wrangler.jsonc"),
    persist: { path: join(state, "v3") },
    remoteBindings: false,
    envFiles: [],
  });
  try {
    return await callback(proxy.env.DB);
  } finally {
    await proxy.dispose();
  }
}

function bootstrap(db, name, id, { verb = "INSERT", outcome = "success" } = {}) {
  const statements = [
    db.prepare(`${verb} INTO admin_users
      (id, identity_issuer, identity_subject, email, role, status)
      VALUES (?, ?, ?, 'owner@example.test', 'owner', 'active')`).bind(id, issuer, id),
  ];
  if (usesTable(name)) {
    statements.push(db.prepare(
      `${verb} INTO admin_bootstrap (singleton, owner_admin_id) VALUES (1, ?)`).bind(id));
  }
  statements.push(db.prepare(`${verb} INTO admin_audit_events
    (id, actor_admin_id, actor_issuer, actor_subject, action, target_type, target_id, outcome)
    VALUES (?, ?, ?, ?, ?, 'admin_user', ?, ?)`)
    .bind(`event-${id}`, id, issuer, id, completed, id, outcome));
  return db.batch(statements);
}

const succeeds = (promise) => promise.then(() => true, () => false);
const total = async (db, table) =>
  (await db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).first()).total;
const attempt = (db, sql) => succeeds(db.prepare(sql).run());

const scenarios = {
  "first bootstrap succeeds": async (db, name) =>
    succeeds(bootstrap(db, name, "first")),
  "plain second bootstrap is rejected, nothing added": async (db, name) => {
    await bootstrap(db, name, "first");
    const second = await succeeds(bootstrap(db, name, "second"));
    return !second && (await total(db, "admin_users")) === 1;
  },
  "20 concurrent attempts leave one Owner and one event": async (db, name) => {
    const results = await Promise.all(Array.from({ length: 20 }, (_, index) =>
      succeeds(bootstrap(db, name, `racer-${index}`))));
    return results.filter(Boolean).length === 1
      && (await total(db, "admin_users")) === 1
      && (await total(db, "admin_audit_events")) === 1;
  },
  "failed audit insert rolls back, retry works": async (db, name) => {
    const bad = await succeeds(bootstrap(db, name, "first", { outcome: "invalid" }));
    const clean = (await total(db, "admin_users")) === 0;
    return !bad && clean && (await succeeds(bootstrap(db, name, "retry")));
  },
  "logging a denied attempt first does not block bootstrap": async (db, name) => {
    await db.prepare(`INSERT INTO admin_audit_events (id, action, outcome)
      VALUES ('denied', ?, 'denied')`).bind(completed).run();
    return succeeds(bootstrap(db, name, "first"));
  },
  "stays closed after deleting the guard record": async (db, name) => {
    await bootstrap(db, name, "first");
    if (usesTable(name)) await attempt(db, "DELETE FROM admin_bootstrap");
    else if (name === "C") await attempt(db, "DELETE FROM admin_users");
    else await attempt(db, "DELETE FROM admin_audit_events");
    return !(await succeeds(bootstrap(db, name, "second")));
  },
  "stays closed after all audit events are purged": async (db, name) => {
    await bootstrap(db, name, "first");
    await db.prepare("DELETE FROM admin_audit_events").run();
    return !(await succeeds(bootstrap(db, name, "second")));
  },
  "stays closed after an UPDATE of the guarded value": async (db, name) => {
    await bootstrap(db, name, "first");
    if (usesTable(name)) await attempt(db, "UPDATE admin_bootstrap SET singleton = 2");
    else if (name === "C") {
      await attempt(db, "UPDATE admin_users SET provisioned_by_admin_id = id");
    } else await attempt(db, "UPDATE admin_audit_events SET action = 'renamed'");
    return !(await succeeds(bootstrap(db, name, "second")));
  },
  "stays closed against INSERT OR REPLACE": async (db, name) => {
    await bootstrap(db, name, "first");
    return !(await succeeds(bootstrap(db, name, "second", { verb: "INSERT OR REPLACE" })));
  },
};

try {
  const table = {};
  for (const name of Object.keys(variants)) {
    prepareTemplate(name);
    for (const [label, scenario] of Object.entries(scenarios)) {
      table[label] ??= {};
      table[label][name] = await withFreshDatabase(name, (db) => scenario(db, name))
        ? "pass" : "FAIL";
    }
  }
  console.table(table);

  await withFreshDatabase("A", async (db) => {
    const error = await db.prepare("BEGIN").run().then(() => null, (reason) => reason.message);
    console.log("SQL BEGIN on local D1:", error ? `rejected (${error.slice(0, 90)}...)` : "accepted");
  });

  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const now = Math.floor(Date.now() / 1000);
  for (const [label, issuedAt] of [["issued 24 hours ago", now - 86_400], ["with no iat claim", null]]) {
    let token = new SignJWT({ email: "owner@example.test" })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(issuer).setAudience("probe-audience").setSubject("synthetic")
      .setExpirationTime(now + 300);
    if (issuedAt !== null) token = token.setIssuedAt(issuedAt);
    const request = new Request("https://example.invalid/", {
      headers: { "cf-access-jwt-assertion": await token.sign(privateKey) },
    });
    const result = await verifyCloudflareAccessRequest(
      request, { teamDomain: issuer, audience: "probe-audience" }, { keySet: publicKey });
    console.log(`Current JWT verifier, unexpired token ${label}:`, result.ok ? "accepted" : "rejected");
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
