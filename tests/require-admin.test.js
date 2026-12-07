import assert from "node:assert/strict";
import test from "node:test";
import { requireAdminPermission } from "../src/lib/auth/require-admin.js";

const identity = Object.freeze({
  issuer: "https://team.example.cloudflareaccess.com",
  subject: "synthetic-admin-subject",
  email: "admin@example.invalid",
});

function createDatabase(row = null, failure = null) {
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
          if (failure) throw failure;
          return row;
        },
      };
    },
  };
}

const request = new Request("https://local.example.invalid/admin");

function verified(identityValue = identity) {
  return async () => ({ ok: true, identity: identityValue });
}

function account(overrides = {}) {
  return {
    id: "admin-local-1",
    identity_issuer: identity.issuer,
    identity_subject: identity.subject,
    role: "owner",
    status: "active",
    ...overrides,
  };
}

test("allows an active mapped administrator with the required permission", async () => {
  const db = createDatabase(account());
  const result = await requireAdminPermission({
    request,
    db,
    accessConfig: {},
    permission: "admin.dashboard.view",
    verify: verified(),
  });

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(db.calls[0].values, [identity.issuer, identity.subject]);
  assert.doesNotMatch(db.calls[0].sql, /email\s*=/i);
});

test("invalid or missing Access tokens are denied before any database lookup", async () => {
  for (const reason of ["missing-or-invalid-token", "invalid-token"]) {
    const db = createDatabase(account());
    const result = await requireAdminPermission({
      request,
      db,
      accessConfig: {},
      permission: "admin.dashboard.view",
      verify: async () => ({ ok: false, reason }),
    });

    assert.deepEqual(result, { ok: false, status: 401 });
    assert.equal(db.calls.length, 0);
  }
});

test("fails closed with service unavailable when Access is not configured", async () => {
  const db = createDatabase(account());
  const result = await requireAdminPermission({
    request,
    db,
    accessConfig: {},
    permission: "admin.dashboard.view",
    verify: async () => ({ ok: false, reason: "not-configured" }),
  });
  assert.deepEqual(result, { ok: false, status: 503 });
  assert.equal(db.calls.length, 0);
});

test("denies unmapped, disabled and insufficiently privileged accounts", async () => {
  const cases = [
    { row: null, permission: "admin.dashboard.view" },
    { row: account({ status: "disabled" }), permission: "admin.dashboard.view" },
    { row: account({ role: "editor" }), permission: "admin.accounts.manage" },
  ];

  for (const item of cases) {
    const result = await requireAdminPermission({
      request,
      db: createDatabase(item.row),
      accessConfig: {},
      permission: item.permission,
      verify: verified(),
    });
    assert.deepEqual(result, { ok: false, status: 403 });
  }
});

test("returns service unavailable for missing D1 binding or database failure", async () => {
  const missing = await requireAdminPermission({
    request,
    db: null,
    accessConfig: {},
    permission: "admin.dashboard.view",
    verify: verified(),
  });
  const failed = await requireAdminPermission({
    request,
    db: createDatabase(null, new Error("private database detail")),
    accessConfig: {},
    permission: "admin.dashboard.view",
    verify: verified(),
  });

  assert.deepEqual(missing, { ok: false, status: 503 });
  assert.deepEqual(failed, { ok: false, status: 503 });
});

test("does not accept caller-supplied role data as an authorization input", async () => {
  const db = createDatabase(account({ role: "editor" }));
  const result = await requireAdminPermission({
    request,
    db,
    accessConfig: {},
    permission: "admin.accounts.manage",
    verify: async () => ({
      ok: true,
      identity: { ...identity, role: "owner" },
    }),
  });

  assert.deepEqual(result, { ok: false, status: 403 });
  assert.deepEqual(db.calls[0].values, [identity.issuer, identity.subject]);
});

test("a throwing verifier is caught, logged with a fixed marker and never reaches D1", async () => {
  const db = createDatabase(account());
  const messages = [];
  const originalError = console.error;
  console.error = (...args) => messages.push(args);

  let result;
  try {
    result = await requireAdminPermission({
      request,
      db,
      accessConfig: {},
      permission: "admin.dashboard.view",
      verify: async () => {
        throw new Error("private verifier detail");
      },
    });
  } finally {
    console.error = originalError;
  }

  assert.deepEqual(result, { ok: false, status: 503 });
  assert.equal(db.calls.length, 0);
  assert.deepEqual(messages, [["[admin-gate] unavailable"]]);
  assert.equal(JSON.stringify(messages).includes("private verifier detail"), false);
});
