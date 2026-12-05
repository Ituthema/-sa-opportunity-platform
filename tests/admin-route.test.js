import assert from "node:assert/strict";
import test from "node:test";
import { createAdminGetHandler } from "../src/lib/auth/admin-route.js";

const request = new Request("https://local.example.invalid/admin");

function makeEnvironment(overrides = {}) {
  return {
    DB: { prepare() {} },
    ACCESS_TEAM_DOMAIN: "https://team.example.cloudflareaccess.com",
    ACCESS_AUDIENCE: "admin-app-audience",
    ...overrides,
  };
}

test("admin GET handler passes the request-scoped environment and exact permission to the gate", async () => {
  const env = makeEnvironment();
  let received;
  const handler = createAdminGetHandler({
    env,
    requirePermission: async (input) => {
      received = input;
      return { ok: true };
    },
  });

  const response = await handler({ request });

  assert.equal(response.status, 200);
  assert.deepEqual(received, {
    request,
    db: env.DB,
    accessConfig: {
      teamDomain: env.ACCESS_TEAM_DOMAIN,
      audience: env.ACCESS_AUDIENCE,
    },
    permission: "admin.dashboard.view",
  });
  assert.deepEqual(await response.json(), {
    workspace: "admin",
    status: "authenticated",
  });
});

test("admin success response does not disclose the local administrator id or role", async () => {
  const handler = createAdminGetHandler({
    env: makeEnvironment(),
    requirePermission: async () => ({
      ok: true,
      admin: { id: "internal-admin-id", role: "owner" },
    }),
  });

  const response = await handler({ request });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal("administrator" in body, false);
  assert.equal(JSON.stringify(body).includes("internal-admin-id"), false);
  assert.equal(JSON.stringify(body).includes("owner"), false);
});

test("admin denial response is generic and carries all required security headers", async () => {
  for (const status of [401, 403, 503]) {
    const handler = createAdminGetHandler({
      env: makeEnvironment(),
      requirePermission: async () => ({ ok: false, status }),
    });

    const response = await handler({ request });

    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error: "Access denied" });
    assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  }
});

test("missing Worker configuration is passed through unchanged and does not create defaults", async () => {
  const env = makeEnvironment({
    ACCESS_TEAM_DOMAIN: undefined,
    ACCESS_AUDIENCE: undefined,
  });
  let received;
  const handler = createAdminGetHandler({
    env,
    requirePermission: async (input) => {
      received = input;
      return { ok: false, status: 503 };
    },
  });

  const response = await handler({ request });

  assert.equal(received.accessConfig.teamDomain, undefined);
  assert.equal(received.accessConfig.audience, undefined);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Access denied" });
});

test("unexpected gate exceptions fail closed with a generic service-unavailable response", async () => {
  const handler = createAdminGetHandler({
    env: makeEnvironment(),
    requirePermission: async () => {
      throw new Error("private gate detail");
    },
  });

  const response = await handler({ request });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Access denied" });
});

test("an undefined gate result fails closed instead of granting access", async () => {
  const handler = createAdminGetHandler({
    env: makeEnvironment(),
    requirePermission: async () => undefined,
  });

  const response = await handler({ request });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Access denied" });
});

test("an unknown gate status is normalised to service unavailable", async () => {
  const handler = createAdminGetHandler({
    env: makeEnvironment(),
    requirePermission: async () => ({ ok: false, status: 418 }),
  });

  const response = await handler({ request });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Access denied" });
});
