import assert from "node:assert/strict";
import test from "node:test";
import { createOuterAdminWorker, extractWorkerVisiblePath } from "../src/lib/auth/admin-worker-boundary.js";
import { recordAdminResponseEvidence } from "../src/lib/auth/admin-response-evidence.js";

const protectedHeaders = {
  "cache-control": "private, no-store",
  "content-type": "application/json; charset=utf-8",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "x-admin-route-guard": "enforced",
};

function guardedResponse(status, body = "guarded", extraHeaders = {}) {
  return new Response(body, {
    status,
    headers: { ...protectedHeaders, ...extraHeaders },
  });
}

function makeWorker(adapterHandler) {
  return createOuterAdminWorker({ adapterHandler });
}

function request(path, method = "GET") {
  return new Request(`https://worker.example.invalid${path}`, { method });
}

async function invoke(path, method, adapterHandler, env = { ADMIN_REQUEST_PROBE: "enabled" }) {
  const worker = makeWorker(adapterHandler);
  const req = request(path, method);
  const response = await worker.fetch(
    req,
    env,
    {},
  );
  return { request: req, response };
}

test("registered GET passes a matching allowed response and emits only the test diagnostic", async () => {
  const { response } = await invoke("/admin", "GET", async (req) => {
    recordAdminResponseEvidence(req, "allowed", 200);
    return guardedResponse(200, "admin");
  });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "admin");
  assert.equal(response.headers.get("x-admin-request-identity-probe"), "passed");
});

test("registered trailing-slash GET passes through when evidence matches", async () => {
  const { response } = await invoke("/admin/", "GET", async (req) => {
    recordAdminResponseEvidence(req, "allowed", 200);
    return guardedResponse(200, "admin");
  });
  assert.equal(response.status, 200);
});

test("valid middleware 401, 403 and unconfigured-Access 503 denials pass through", async () => {
  for (const status of [401, 403, 503]) {
    const { response } = await invoke("/admin", "GET", async (req) => {
      recordAdminResponseEvidence(req, "denied", status);
      return guardedResponse(status, JSON.stringify({ error: "Access denied" }));
    });
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error: "Access denied" });
  }
});

test("a valid guarded 503 with allowed evidence is not confused with a denial", async () => {
  const { response } = await invoke("/admin", "GET", async (req) => {
    recordAdminResponseEvidence(req, "allowed", 503);
    return guardedResponse(503, "temporarily unavailable");
  });
  assert.equal(response.status, 503);
  assert.equal(await response.text(), "temporarily unavailable");
});

test("a 2xx response with denied evidence is replaced by generic 503", async () => {
  const { response } = await invoke("/admin", "GET", async (req) => {
    recordAdminResponseEvidence(req, "denied", 200);
    return guardedResponse(200, "must not escape");
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Service unavailable" });
});

test("a forged public guard header without private request evidence is rejected", async () => {
  const { response } = await invoke("/admin", "GET", async () =>
    guardedResponse(200, "forged", {
      "x-admin-route-guard": "enforced",
    }),
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Service unavailable" });
});

test("evidence must be bound to the exact Request object", async () => {
  const { response } = await invoke("/admin", "GET", async (req) => {
    const cloned = new Request(req);
    recordAdminResponseEvidence(cloned, "allowed", 200);
    return guardedResponse(200, "wrong request");
  });
  assert.equal(response.status, 503);
});

test("evidence status must exactly match the final adapter response", async () => {
  const { response } = await invoke("/admin", "GET", async (req) => {
    recordAdminResponseEvidence(req, "denied", 403);
    return guardedResponse(401, "mismatch");
  });
  assert.equal(response.status, 503);
});

test("missing required protected response headers are replaced with generic 503", async () => {
  const { response } = await invoke("/admin", "GET", async (req) => {
    recordAdminResponseEvidence(req, "allowed", 200);
    return new Response("missing headers", { status: 200 });
  });
  assert.equal(response.status, 503);
});

test("all adapter redirects are replaced with generic 503", async () => {
  const { response } = await invoke("/admin", "GET", async (req) => {
    recordAdminResponseEvidence(req, "denied", 308);
    return guardedResponse(308, "redirect", { location: "/admin/" });
  });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("location"), null);
});

test("an adapter exception becomes generic protected 503", async () => {
  const { response } = await invoke("/admin", "GET", async () => {
    throw new Error("private adapter detail");
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Service unavailable" });
});

test("unsupported methods on exact admin paths return 405 before adapter invocation", async () => {
  for (const path of ["/admin", "/admin/"]) {
    let calls = 0;
    const { response } = await invoke(path, "POST", async () => {
      calls += 1;
      return guardedResponse(200);
    });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, HEAD");
    assert.equal(calls, 0);
  }
});

test("unregistered protected paths return generic 404 before adapter invocation", async () => {
  for (const path of [
    "/api/admin",
    "/api/admin/child",
    "/admin/child",
    "//admin",
    "/%61dmin",
    "/api/%61dmin",
    "/admin%2f..%2fhealth",
    "/admin%5c..%5chealth",
    "/%252561dmin",
  ]) {
    let calls = 0;
    const { response } = await invoke(path, "GET", async () => {
      calls += 1;
      return new Response("public fallback");
    });
    if (path === "/administrator") {
      assert.equal(response.status, 200);
      assert.equal(calls, 1);
    } else {
      assert.equal(response.status, 404, path);
      assert.equal(calls, 0, path);
      assert.deepEqual(await response.json(), { error: "Not found" });
    }
  }
});

test("outer-generated HEAD denials have no response body", async () => {
  const { response } = await invoke("/api/admin", "HEAD", async () => {
    assert.fail("unregistered protected path must not reach adapter");
  });
  assert.equal(response.status, 404);
  assert.equal(await response.text(), "");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});


test("raw path extraction preserves dot segments, repeated separators and query separation", () => {
  assert.equal(
    extractWorkerVisiblePath("https://worker.example.invalid/admin/../health?tab=1"),
    "/admin/../health",
  );
  assert.equal(
    extractWorkerVisiblePath("https://worker.example.invalid//admin"),
    "//admin",
  );
  assert.equal(
    extractWorkerVisiblePath("https://worker.example.invalid/admin%2f..%2fhealth"),
    "/admin%2f..%2fhealth",
  );
  assert.equal(extractWorkerVisiblePath("https://worker.example.invalid?tab=1"), "/");
});


test("non-protected requests pass through with the original Response unchanged", async () => {
  for (const path of ["/administrator", "/api/administrator", "/health"]) {
    const upstream = new Response("public response", {
      status: 200,
      headers: { "x-public": "unchanged" },
    });
    let receivedRequest;
    const { request: originalRequest, response } = await invoke(
      path,
      "GET",
      async (req) => {
        receivedRequest = req;
        return upstream;
      },
      {},
    );
    assert.equal(receivedRequest, originalRequest);
    assert.equal(response, upstream);
    assert.equal(response.headers.get("x-public"), "unchanged");
    assert.equal(response.headers.get("x-admin-worker-visible-path"), null);
  }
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

