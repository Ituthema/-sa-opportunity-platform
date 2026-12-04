import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizeAdminPermission,
  hasAdminPermission,
  resolveAdminAccount,
} from "../src/lib/auth/admin-authorization.js";

function createDatabase(account = null) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const call = { sql, values: [] };
      calls.push(call);
      return {
        bind(...values) {
          call.values = values;
          return this;
        },
        async first() {
          return account;
        },
      };
    },
  };
}

const identity = Object.freeze({
  issuer: "https://team.example.cloudflareaccess.com",
  subject: "synthetic-user-123",
  email: "different-email@example.invalid",
});

function account(overrides = {}) {
  return {
    id: "admin-1",
    identity_issuer: identity.issuer,
    identity_subject: identity.subject,
    role: "editor",
    status: "active",
    ...overrides,
  };
}

test("maps only the exact verified issuer and subject pair", async () => {
  const db = createDatabase(account());

  const result = await resolveAdminAccount(db, identity);

  assert.deepEqual(result, {
    ok: true,
    admin: { id: "admin-1", role: "editor" },
  });
  assert.match(db.calls[0].sql, /identity_issuer = \?1/);
  assert.match(db.calls[0].sql, /identity_subject = \?2/);
  assert.deepEqual(db.calls[0].values, [identity.issuer, identity.subject]);
  assert.doesNotMatch(db.calls[0].sql, /email\s*=/i);
});

test("does not query when the external identity is missing or malformed", async () => {
  const db = createDatabase();

  assert.deepEqual(await resolveAdminAccount(db, null), {
    ok: false,
    reason: "invalid-identity",
  });
  assert.deepEqual(await resolveAdminAccount(db, {
    issuer: " ",
    subject: identity.subject,
  }), {
    ok: true,
    admin: { id: "admin-1", role: "editor" },
  });
  assert.equal(db.calls.length, 1);
});

test("rejects an identity that has no local account", async () => {
  const db = createDatabase(null);

  assert.deepEqual(await resolveAdminAccount(db, identity), {
    ok: false,
    reason: "not-mapped",
  });
});

test("rejects a database row that does not exactly match the verified identity", async () => {
  const db = createDatabase(account({ identity_subject: "different-subject" }));

  assert.deepEqual(await resolveAdminAccount(db, identity), {
    ok: false,
    reason: "not-mapped",
  });
});

test("rejects disabled administrators", async () => {
  const db = createDatabase(account({ status: "disabled" }));

  assert.deepEqual(await resolveAdminAccount(db, identity), {
    ok: false,
    reason: "disabled",
  });
});

test("rejects unknown roles and malformed administrator identifiers", async () => {
  assert.deepEqual(
    await resolveAdminAccount(createDatabase(account({ role: "superuser" })), identity),
    { ok: false, reason: "invalid-role" },
  );
  assert.deepEqual(
    await resolveAdminAccount(createDatabase(account({ id: "" })), identity),
    { ok: false, reason: "not-mapped" },
  );
});

test("enforces the fixed Owner, Editor and Reviewer permission matrix", () => {
  assert.equal(hasAdminPermission("owner", "admin.accounts.manage"), true);
  assert.equal(hasAdminPermission("editor", "opportunity.draft.create"), true);
  assert.equal(hasAdminPermission("editor", "opportunity.publish"), false);
  assert.equal(hasAdminPermission("reviewer", "opportunity.review.approve"), true);
  assert.equal(hasAdminPermission("reviewer", "opportunity.draft.edit"), false);
});

test("denies unknown roles, permissions and malformed permission inputs", () => {
  assert.equal(hasAdminPermission("owner", "arbitrary.permission"), false);
  assert.equal(hasAdminPermission("unknown", "admin.dashboard.view"), false);
  assert.equal(hasAdminPermission(null, "admin.dashboard.view"), false);
  assert.equal(hasAdminPermission("owner", null), false);
});

test("authorises only after successful local mapping and role permission checks", async () => {
  const editorDb = createDatabase(account({ role: "editor" }));
  const allowed = await authorizeAdminPermission(
    editorDb,
    identity,
    "opportunity.draft.create",
  );
  assert.equal(allowed.ok, true);
  assert.deepEqual(allowed.admin, { id: "admin-1", role: "editor" });

  const denied = await authorizeAdminPermission(
    editorDb,
    identity,
    "opportunity.publish",
  );
  assert.deepEqual(denied, { ok: false, reason: "forbidden" });
});

test("does not authorise a disabled account even for dashboard access", async () => {
  const db = createDatabase(account({ status: "disabled" }));

  assert.deepEqual(
    await authorizeAdminPermission(db, identity, "admin.dashboard.view"),
    { ok: false, reason: "disabled" },
  );
});
