import assert from "node:assert/strict";
import test from "node:test";
import {
  createAdminGetHandler,
  createAdminHeadHandler,
} from "../src/lib/auth/admin-route.js";
import {
  getAdminRequestDecision,
  isAdminRequestAuthorized,
  markAdminRequestAuthorized,
} from "../src/lib/auth/admin-request-decision.js";

const request = new Request("https://local.example.invalid/admin");
const authorizedLocals = {};
markAdminRequestAuthorized(authorizedLocals, {
  kind: "permission",
  path: "/admin",
  method: "GET",
  permission: "admin.dashboard.view",
});

test("admin GET handler requires the central request-local authorization decision", async () => {
  const handler = createAdminGetHandler();

  const denied = await handler({ request, locals: {} });
  assert.equal(denied.status, 503);
  assert.equal(denied.headers.get("x-admin-route-guard"), null);
  assert.deepEqual(await denied.json(), { error: "Access denied" });

  const allowed = await handler({ request, locals: authorizedLocals });
  assert.equal(allowed.status, 200);
  assert.deepEqual(await allowed.json(), {
    workspace: "admin",
    status: "authenticated",
  });
});

test("a plain locals property cannot forge the authorization decision", async () => {
  const handler = createAdminGetHandler();
  const forged = { adminAuthorized: true, authorization: { ok: true } };

  const response = await handler({ request, locals: forged });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Access denied" });
});

test("admin GET success response does not disclose the local administrator id or role", async () => {
  const response = await createAdminGetHandler()({ request, locals: authorizedLocals });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal("administrator" in body, false);
  assert.equal(JSON.stringify(body).includes("internal-admin-id"), false);
  assert.equal(JSON.stringify(body).includes("owner"), false);
});

test("admin HEAD handler shares the authorization decision and never returns a body", async () => {
  const handler = createAdminHeadHandler();
  const denied = await handler({ locals: {} });
  assert.equal(denied.status, 503);
  assert.equal(await denied.text(), "");

  const allowed = await handler({ locals: authorizedLocals });
  assert.equal(allowed.status, 200);
  assert.equal(await allowed.text(), "");
  assert.equal(allowed.headers.get("cache-control"), "private, no-store");
});

test("handler responses retain all required security headers", async () => {
  const response = await createAdminGetHandler()({ request, locals: authorizedLocals });
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});
