import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalPathCandidates,
  createAdminRequestBoundary,
  isProtectedAdminPath,
} from "../src/lib/auth/admin-route-boundary.js";
import { isAdminRequestAuthorized } from "../src/lib/auth/admin-request-decision.js";
import {
  beginAdminRequestProbe,
  getAdminResponseEvidence,
} from "../src/lib/auth/admin-response-evidence.js";

const env = {
  DB: { prepare() {} },
  ACCESS_TEAM_DOMAIN: "https://team.example.cloudflareaccess.com",
  ACCESS_AUDIENCE: "synthetic-admin-audience",
};

function makeContext(path, {
  method = "GET",
  routePattern = "/admin",
  locals = {},
  headers = {},
} = {}) {
  const request = new Request(`https://local.example.invalid${path}`, { method, headers });
  return { request, url: new URL(request.url), routePattern, locals };
}

function makeBoundary(authorize = async () => ({ ok: false, status: 503 }), environment = env) {
  let calls = 0;
  const boundary = createAdminRequestBoundary({
    env: environment,
    requirePermission: async (input) => {
      calls += 1;
      return authorize(input);
    },
  });
  return { boundary, calls: () => calls };
}

function assertProtectedHeaders(response) {
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-admin-route-guard"), "enforced");
}

test("canonical path classification protects encoded, repeated, case and separator variants", () => {
  for (const path of [
    "/admin",
    "/admin/",
    "/admin//",
    "//admin",
    "/ADMIN",
    "/%61dmin",
    "/%41dmin",
    "/%2561dmin",
    "/%2541dmin",
    "/admin%2fchild",
    "/admin%5cchild",
    "/admin;x",
    "/admin%00",
    "/%61dmin%ZZ",
    "/%61dmin/%FF",
    "/api/admin",
    "/api/%61dmin",
    "/admin/../health",
    "/admin\\..\\health",
    "/admin%2f..%2fhealth",
    "/api/admin%2f%2e%2e%2fhealth",
    "/admin%5c..%5chealth",
    "/admin%255c..%255chealth",
    "/api/admin%5c%2e%2e%5chealth",
    "/%252561dmin",
    "/admin%252f..%252fhealth",
  ]) {
    assert.equal(isProtectedAdminPath(path), true, path);
  }
});

test("path classification is segment-aware and protects encoded traversal before dispatch", () => {
  assert.equal(isProtectedAdminPath("/administrator"), false);
  assert.equal(isProtectedAdminPath("/api/administrator"), false);
  assert.equal(isProtectedAdminPath("/admin/%2e%2e/health"), true);
  assert.ok(canonicalPathCandidates("/admin/%2e%2e/health").includes("/health"));
  assert.equal(isProtectedAdminPath("/admin/../health"), true);
  assert.equal(isProtectedAdminPath("/admin\\..\\health"), true);
  assert.equal(isProtectedAdminPath("/admin%2f..%2fhealth"), true);
  assert.equal(isProtectedAdminPath("/api/admin%2f%2e%2e%2fhealth"), true);
  assert.equal(isProtectedAdminPath("/admin%5c..%5chealth"), true);
  assert.equal(isProtectedAdminPath("/admin%255c..%255chealth"), true);
  assert.equal(isProtectedAdminPath("/api/admin%5c%2e%2e%5chealth"), true);
  assert.equal(isProtectedAdminPath("/%252561dmin"), true);
  assert.equal(isProtectedAdminPath("/admin%252f..%252fhealth"), true);
  assert.equal(isProtectedAdminPath("/foo/../admin"), true);
  assert.equal(isProtectedAdminPath("/administrator"), false);
  assert.equal(isProtectedAdminPath("/api/administrator"), false);
  assert.equal(isProtectedAdminPath("/public?next=/admin"), false);
});

test("public routes pass through without authentication or D1 work", async () => {
  const { boundary, calls } = makeBoundary();
  let nextCalls = 0;
  const response = await boundary(
    makeContext("/health", { routePattern: "/health" }),
    async () => {
      nextCalls += 1;
      return new Response("healthy", { status: 200 });
    },
  );
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "healthy");
  assert.equal(calls(), 0);
  assert.equal(nextCalls, 1);
});

test("unregistered nested admin paths return 404 before authentication", async () => {
  const { boundary, calls } = makeBoundary();
  let nextCalls = 0;
  const response = await boundary(
    makeContext("/admin/unregistered", { routePattern: null }),
    async () => {
      nextCalls += 1;
      return new Response("must not run");
    },
  );
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Not found" });
  assertProtectedHeaders(response);
  assert.equal(calls(), 0);
  assert.equal(nextCalls, 0);
});

test("canonical aliases that Astro did not match return 404 before authentication", async () => {
  const { boundary, calls } = makeBoundary();
  const response = await boundary(
    makeContext("/%61dmin", { routePattern: null }),
    async () => new Response("must not run"),
  );
  assert.equal(response.status, 404);
  assertProtectedHeaders(response);
  assert.equal(calls(), 0);
});

test("a known path with an unsupported method can return 405 without a route pattern", async () => {
  const { boundary, calls } = makeBoundary();
  const response = await boundary(
    makeContext("/admin", { method: "POST", routePattern: null }),
    async () => new Response("must not run"),
  );
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, HEAD");
  assertProtectedHeaders(response);
  assert.equal(calls(), 0);
});

test("a public catch-all route cannot receive an admin-looking URL", async () => {
  const { boundary, calls } = makeBoundary();
  let nextCalls = 0;
  const response = await boundary(
    makeContext("/admin/private", { routePattern: "/[...slug]" }),
    async () => {
      nextCalls += 1;
      return new Response("catch-all data");
    },
  );
  assert.equal(response.status, 404);
  assertProtectedHeaders(response);
  assert.equal(calls(), 0);
  assert.equal(nextCalls, 0);
});

test("unsupported methods are rejected before authentication with explicit Allow", async () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "patch", "FROB"]) {
    const { boundary, calls } = makeBoundary();
    const response = await boundary(
      makeContext("/admin", { method, routePattern: "/admin" }),
      async () => new Response("must not run"),
    );
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.get("allow"), "GET, HEAD", method);
    assertProtectedHeaders(response);
    assert.equal(calls(), 0);
  }
});

test("configured Access with missing/invalid assertion is a generic 401", async () => {
  const { boundary } = makeBoundary(async () => ({ ok: false, status: 401 }));
  const response = await boundary(
    makeContext("/admin", { routePattern: "/admin" }),
    async () => new Response("must not run"),
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Access denied" });
  assertProtectedHeaders(response);
});

test("unconfigured Access and authorization infrastructure failures are generic 503", async () => {
  for (const authorize of [
    async () => ({ ok: false, status: 503 }),
    async () => { throw new Error("private auth detail"); },
  ]) {
    const { boundary } = makeBoundary(authorize);
    const response = await boundary(
      makeContext("/admin", { routePattern: "/admin" }),
      async () => new Response("must not run"),
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "Access denied" });
    assertProtectedHeaders(response);
  }
});

test("missing Worker configuration is passed to the gate unchanged and fails closed", async () => {
  let received;
  const { boundary } = makeBoundary(async (input) => {
    received = input;
    return { ok: false, status: 503 };
  }, {});
  const response = await boundary(
    makeContext("/admin", { routePattern: "/admin" }),
    async () => new Response("must not run"),
  );
  assert.equal(received.accessConfig.teamDomain, undefined);
  assert.equal(received.accessConfig.audience, undefined);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Access denied" });
  assertProtectedHeaders(response);
});

test("undefined authorization results and unknown statuses fail closed as 503", async () => {
  for (const authorize of [
    async () => undefined,
    async () => ({ ok: false, status: 418 }),
  ]) {
    const { boundary } = makeBoundary(authorize);
    const response = await boundary(
      makeContext("/admin", { routePattern: "/admin" }),
      async () => new Response("must not run"),
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "Access denied" });
    assertProtectedHeaders(response);
  }
});

test("a verified identity without permission is a generic 403", async () => {
  const { boundary } = makeBoundary(async () => ({ ok: false, status: 403 }));
  const response = await boundary(
    makeContext("/admin", { routePattern: "/admin" }),
    async () => new Response("must not run"),
  );
  assert.equal(response.status, 403);
  assertProtectedHeaders(response);
});

test("the central boundary marks locals, authorizes once, and adds headers to handler responses", async () => {
  const { boundary, calls } = makeBoundary(async (input) => {
    assert.equal(input.permission, "admin.dashboard.view");
    assert.equal(input.request, context.request);
    assert.equal(input.db, env.DB);
    assert.deepEqual(input.accessConfig, {
      teamDomain: env.ACCESS_TEAM_DOMAIN,
      audience: env.ACCESS_AUDIENCE,
    });
    return { ok: true };
  });
  const context = makeContext("/admin", { routePattern: "/admin" });
  const response = await boundary(context, async () => new Response("admin"));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "admin");
  assert.equal(calls(), 1);
  assert.equal(isAdminRequestAuthorized(context.locals), true);
  assertProtectedHeaders(response);
});

test("HEAD is authorised using the registered GET permission and never returns a body", async () => {
  const { boundary } = makeBoundary(async () => ({ ok: true }));
  const response = await boundary(
    makeContext("/admin", { method: "HEAD", routePattern: "/admin" }),
    async () => new Response("must be stripped"),
  );
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "");
  assertProtectedHeaders(response);
});

test("handler exceptions become generic 503 responses and cannot escape the boundary", async () => {
  const { boundary } = makeBoundary(async () => ({ ok: true }));
  const response = await boundary(
    makeContext("/admin", { routePattern: "/admin" }),
    async () => { throw new Error("private handler detail"); },
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Access denied" });
  assertProtectedHeaders(response);
});

test("middleware responses for protected paths include headers even when no route matches", async () => {
  const { boundary } = makeBoundary();
  const response = await boundary(
    makeContext("/api/admin/not-built", { routePattern: null }),
    async () => new Response("must not run"),
  );
  assert.equal(response.status, 404);
  assertProtectedHeaders(response);
});


test("middleware records final allowed evidence after the downstream handler completes", async () => {
  const context = makeContext("/admin", { routePattern: "/admin" });
  const token = beginAdminRequestProbe(context.request);
  const { boundary } = makeBoundary(async () => ({ ok: true }));
  let handlerCompleted = false;
  const response = await boundary(context, async () => {
    handlerCompleted = true;
    return new Response("created", { status: 201 });
  });
  assert.equal(handlerCompleted, true);
  assert.equal(response.status, 201);
  assert.deepEqual(getAdminResponseEvidence(context.request, token), {
    outcome: "allowed",
    status: 201,
  });
});

test("middleware records every final authorization denial with denied outcome and exact status", async () => {
  for (const status of [401, 403, 503]) {
    const context = makeContext("/admin", { routePattern: "/admin" });
    const token = beginAdminRequestProbe(context.request);
    const { boundary } = makeBoundary(async () => ({ ok: false, status }));
    const response = await boundary(context, async () => {
      assert.fail("denied authorization must not invoke the handler");
    });
    assert.equal(response.status, status);
    assert.deepEqual(getAdminResponseEvidence(context.request, token), {
      outcome: "denied",
      status,
    });
  }
});

test("a handler exception is recorded as denied with its final 503 status", async () => {
  const context = makeContext("/admin", { routePattern: "/admin" });
  const token = beginAdminRequestProbe(context.request);
  const { boundary } = makeBoundary(async () => ({ ok: true }));
  const response = await boundary(context, async () => {
    throw new Error("private handler failure");
  });
  assert.equal(response.status, 503);
  assert.deepEqual(getAdminResponseEvidence(context.request, token), {
    outcome: "denied",
    status: 503,
  });
});


test("outer wrapper strips bodies from allowed HEAD responses", async () => {
  const { response } = await invoke("/admin", "HEAD", async (req) => {
    recordAdminResponseEvidence(req, "allowed", 200);
    return guardedResponse(200, "must not be sent");
  });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "");
});

test("a valid guarded middleware 404 denial passes through", async () => {
  const { response } = await invoke("/admin", "GET", async (req) => {
    recordAdminResponseEvidence(req, "denied", 404);
    return guardedResponse(404, JSON.stringify({ error: "Not found" }));
  });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Not found" });
});
