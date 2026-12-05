import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizeAdminPermission,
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
          if (account instanceof Error) throw account;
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
    ok: false,
    reason: "invalid-identity",
  });
  assert.equal(db.calls.length, 0);
});

test("rejects an identity that has no local account", async () => {
  const db = createDatabase(null);

  assert.deepEqual(await resolveAdminAccount(db, identity), {
    ok: false,
    reason: "not-mapped",
  });
});

test("rejects a database row whose issuer or subject differs from the verified identity", async () => {
  const wrongSubject = createDatabase(account({ identity_subject: "different-subject" }));
  const wrongIssuer = createDatabase(account({ identity_issuer: "https://other.example.invalid" }));

  assert.deepEqual(await resolveAdminAccount(wrongSubject, identity), {
    ok: false,
    reason: "not-mapped",
  });
  assert.deepEqual(await resolveAdminAccount(wrongIssuer, identity), {
    ok: false,
    reason: "not-mapped",
  });
});

test("rejects a blank subject before querying the database", async () => {
  const db = createDatabase(account());

  assert.deepEqual(await resolveAdminAccount(db, {
    issuer: identity.issuer,
    subject: "  ",
  }), {
    ok: false,
    reason: "invalid-identity",
  });
  assert.equal(db.calls.length, 0);
});

test("reports an unavailable database separately from an invalid identity", async () => {
  assert.deepEqual(await resolveAdminAccount(null, identity), {
    ok: false,
    reason: "unavailable",
  });
  assert.deepEqual(await resolveAdminAccount({}, identity), {
    ok: false,
    reason: "unavailable",
  });
});

test("accepts only the exact active status and rejects every other status", async () => {
  const disabled = createDatabase(account({ status: "disabled" }));
  const pending = createDatabase(account({ status: "pending" }));
  const unexpected = createDatabase(account({ status: "unexpected" }));
  const missing = createDatabase(account({ status: undefined }));

  assert.deepEqual(await resolveAdminAccount(disabled, identity), {
    ok: false,
    reason: "disabled",
  });
  assert.deepEqual(await resolveAdminAccount(pending, identity), {
    ok: false,
    reason: "disabled",
  });
  assert.deepEqual(await resolveAdminAccount(unexpected, identity), {
    ok: false,
    reason: "disabled",
  });
  assert.deepEqual(await resolveAdminAccount(missing, identity), {
    ok: false,
    reason: "disabled",
  });
});

test("propagates database query failures so callers can fail closed", async () => {
  const failure = new Error("synthetic database failure");
  await assert.rejects(
    resolveAdminAccount(createDatabase(failure), identity),
    /synthetic database failure/,
  );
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

test("matrix: every role and permission cell", async () => {
  const matrix = {
    "admin.dashboard.view": "OER",
    "admin.accounts.manage": "O",
    "admin.security.manage": "O",
    "opportunity.draft.create": "OE",
    "opportunity.draft.edit": "OE",
    "opportunity.source.manage": "OER",
    "opportunity.verification.record": "OR",
    "opportunity.review.approve": "OR",
    "opportunity.review.reject": "OR",
    "opportunity.publish": "OR",
    "opportunity.unpublish": "OR",
    "opportunity.close": "OR",
    "opportunity.archive": "OR",
  };
  const roles = { O: "owner", E: "editor", R: "reviewer" };

  for (const [permission, allowed] of Object.entries(matrix)) {
    for (const [code, role] of Object.entries(roles)) {
      const result = await authorizeAdminPermission(
        createDatabase(account({ role })),
        identity,
        permission,
      );
      assert.equal(result.ok, allowed.includes(code), `${role} ${permission}`);
    }
  }
});

test("denies unknown roles and permissions", async () => {
  assert.deepEqual(
    await authorizeAdminPermission(
      createDatabase(account({ role: "unknown" })),
      identity,
      "admin.dashboard.view",
    ),
    { ok: false, reason: "invalid-role" },
  );
  assert.deepEqual(
    await authorizeAdminPermission(createDatabase(account()), identity, "unknown.permission"),
    { ok: false, reason: "forbidden" },
  );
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
