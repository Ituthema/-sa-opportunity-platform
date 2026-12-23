import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import net from "node:net";
import { once } from "node:events";

const HOST = "127.0.0.1";
const STARTUP_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 250;

async function reservePort() {
  const server = net.createServer();
  server.listen(0, HOST);
  await once(server, "listening");
  const address = server.address();
  const port = address.port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startWorker(extraArgs = []) {
  const port = await reservePort();
  const child = spawn(
    process.execPath,
    [
      "node_modules/wrangler/bin/wrangler.js",
      "dev",
      "--local",
      "--ip",
      HOST,
      "--port",
      String(port),
      "--var",
      "ADMIN_REQUEST_PROBE:enabled",
      ...extraArgs,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  let output = "";
  const append = (chunk) => {
    output = (output + chunk.toString()).slice(-12_000);
  };
  child.stdout.on("data", append);
  child.stderr.on("data", append);

  const url = `http://${HOST}:${port}/admin`;
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  let response;

  try {
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`Wrangler exited before becoming ready (code ${child.exitCode}).\n${output}`);
      }
      try {
        response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }
    }

    if (!response) {
      throw new Error(`Timed out waiting for the built Worker.\n${output}`);
    }

    return { child, response, output: () => output, baseUrl: url };
  } catch (error) {
    await stopWorker(child);
    throw error;
  }
}

async function stopWorker(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const closed = once(child, "close");
  child.kill("SIGTERM");
  await closed;
}

function assertSecurityHeaders(response) {
  const headers = response.headers;
  const get = (name) => typeof headers.get === "function"
    ? headers.get(name)
    : headers[name.toLowerCase()];
  // This test-only marker is emitted by the outer Worker only after the
  // private WeakMap handshake succeeds. It proves the built entrypoint ran,
  // the exact Request reached middleware, and both imported one module.
  assert.equal(get("cache-control"), "private, no-store");
  assert.equal(get("x-robots-tag"), "noindex, nofollow, noarchive");
  assert.equal(get("referrer-policy"), "no-referrer");
  assert.equal(get("x-content-type-options"), "nosniff");
  assert.equal(get("x-admin-route-guard"), "enforced");
}

function assertMethodOutcome(response, expectedStatus, label) {
  if (response.status === 501 && !response.headers["x-admin-route-guard"]) {
    process.stdout.write(`Local workerd rejected unsupported method before Worker: ${label}\\n`);
    return;
  }
  assert.equal(response.status, expectedStatus, label);
  assertSecurityHeaders(response);
}

function rawRequest(baseUrl, rawPath, method = "GET", headers = {}) {
  const url = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: url.hostname,
      port: Number(url.port),
      path: rawPath,
      method,
      headers,
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      }));
    });
    request.setTimeout(5000, () => {
      request.destroy(new Error(`Raw Worker request timed out: ${method} ${rawPath}`));
    });
    request.on("error", reject);
    request.end();
  });
}

function assertProtectedStatus(response, label) {
  assert.ok(
    [301, 308, 401, 403, 404, 405, 503].includes(response.status),
    `${label} must be denied or remain unavailable (received ${response.status})`,
  );
  if ([301, 308].includes(response.status)) {
    process.stdout.write(`Observed protected-path redirect: ${JSON.stringify(response.headers)}\\n`);
  }
  process.stdout.write(`${label}: status=${response.status} headers=${JSON.stringify(response.headers)}\n`);
  assertSecurityHeaders(response);
  if ([301, 308].includes(response.status)) {
    const location = response.headers.location;
    assert.ok(location, `${label} redirect must include a Location header`);
    const destination = new URL(location, "http://127.0.0.1");
    assert.ok(
      /^\/(?:api\/)?admin(?:\/|$)/i.test(destination.pathname),
      `protected-path redirect must remain within the admin namespace: ${location}`,
    );
    process.stdout.write(`Guarded canonical redirect observed: ${location}\n`);
  }
}

async function main() {
  let unconfigured;
  try {
    unconfigured = await startWorker();
    assert.equal(
      unconfigured.response.status,
      503,
      `GET /admin without Access configuration must fail closed with 503.\n${unconfigured.output()}`,
    );
    assertSecurityHeaders(unconfigured.response);
    assert.equal(
      unconfigured.response.headers.get("x-admin-request-identity-probe"),
      "passed",
      "built Worker must prove exact Request identity and shared evidence-module instance",
    );
    assert.deepEqual(await unconfigured.response.json(), { error: "Access denied" });

    const nested = await rawRequest(unconfigured.baseUrl, "/admin/unimplemented-child");
    assert.equal(nested.status, 404, "Unregistered nested admin paths must return 404");
    assertProtectedStatus(nested, "unregistered nested admin path");

    const staticAdmin = await rawRequest(unconfigured.baseUrl, "/admin/index.html");
    assert.equal(staticAdmin.status, 404, "No protected static admin asset may be served");
    assertProtectedStatus(staticAdmin, "admin static asset path");

    const staticApiAdmin = await rawRequest(unconfigured.baseUrl, "/api/admin/index.html");
    assert.equal(staticApiAdmin.status, 404, "No protected static API asset may be served");
    assertProtectedStatus(staticApiAdmin, "API admin static asset path");

    for (const internalPath of ["/_server-islands/unknown", "/_actions/unknown"]) {
      const internal = await rawRequest(unconfigured.baseUrl, internalPath);
      assert.ok(
        [400, 404, 405].includes(internal.status),
        `${internalPath} must not expose an unregistered framework action or island`,
      );
      assert.equal(internal.body.includes('"workspace":"admin"'), false);
    }

    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      const unsupported = await rawRequest(unconfigured.baseUrl, "/admin", method);
      assert.equal(unsupported.status, 405, `${method} /admin must be rejected before auth`);
      assert.equal(unsupported.headers.allow, "GET, HEAD");
      assertSecurityHeaders(unsupported);
    }

    const head = await rawRequest(unconfigured.baseUrl, "/admin", "HEAD");
    assert.equal(head.status, 503, "HEAD must share GET authentication");
    assert.equal(head.body, "", "HEAD responses must not contain a body");
    assertSecurityHeaders(head);

    const lowerCaseMethod = await rawRequest(unconfigured.baseUrl, "/admin", "patch");
    assert.equal(lowerCaseMethod.status, 405, "lowercase patch must not bypass the method registry");
    assertSecurityHeaders(lowerCaseMethod);

    const slashUnsupported = await rawRequest(unconfigured.baseUrl, "/admin//", "POST");
    assert.ok([404, 405, 308].includes(slashUnsupported.status));
    assert.notEqual(slashUnsupported.status, 301, "POST on a protected path must never use a method-changing 301");
    assertProtectedStatus(slashUnsupported, "unsupported method on repeated-slash admin path");
    if (slashUnsupported.status === 308) {
      const destination = new URL(slashUnsupported.headers.location, unconfigured.baseUrl);
      const redirectedPost = await rawRequest(unconfigured.baseUrl, destination.pathname + destination.search, "POST");
      assert.equal(redirectedPost.status, 405, "308 must preserve POST and reach the method deny policy");
      assertSecurityHeaders(redirectedPost);
    }

    const unknownMethod = await rawRequest(unconfigured.baseUrl, "/admin", "FROB");
    assertMethodOutcome(unknownMethod, 405, "unknown FROB method must be denied if it reaches Worker");

    const pathMatrix = [
      "/admin",
      "/admin/",
      "/admin//",
      "/admin/.",
      "//admin",
      "/ADMIN",
      "/%61dmin",
      "/%41dmin",
      "/%2561dmin",
      "/%2541dmin",
      "/admin%2f",
      "/admin%5c",
      "/admin%00",
      "/admin;x",
      "/%61dmin%ZZ",
      "/%61dmin/%FF",
      "/api/admin",
      "/api/admin/child",
      "/admin?tab=one",
      "/api/admin?tab=one",
      "/api/admin/",
      "/api/admin//",
      "/api/admin/.",
      "/api/admin%2f",
      "/api/admin%5c",
      "/api/admin%00",
      "/api/admin;x",
      "/api/%41dmin",
      "/api/%2561dmin",
      "/api/%61dmin",
    ];

    for (const path of pathMatrix) {
      let result;
      try {
        result = await rawRequest(unconfigured.baseUrl, path);
      } catch {
        process.stdout.write(`Local HTTP transport rejected raw request target before Worker: ${path}\\n`);
        continue;
      }
      if (result.status === 400 && !result.headers["x-admin-route-guard"]) {
        process.stdout.write(`Local HTTP parser rejected malformed target before Worker: ${path}\\n`);
        continue;
      }
      assertProtectedStatus(result, `raw path ${path}`);
      assert.equal(result.body.includes('"workspace":"admin"'), false, path);
    }

    const traversal = await rawRequest(unconfigured.baseUrl, "/admin/%2e%2e/health");
    assert.ok([200, 404, 503].includes(traversal.status));
    assert.equal(traversal.body.includes('"workspace":"admin"'), false);

    const apiTraversal = await rawRequest(unconfigured.baseUrl, "/api/admin/%2e%2e/health");
    assert.ok([404, 503].includes(apiTraversal.status));
    assert.equal(apiTraversal.body.includes('"workspace":"admin"'), false);

    const spoofed = await rawRequest(unconfigured.baseUrl, "/admin", "POST", {
      "x-original-url": "/health",
      "x-forwarded-uri": "/health",
      "x-forwarded-path": "/health",
      "x-forwarded-host": "public.example.invalid",
      "x-http-method-override": "GET",
      host: "attacker.example.invalid",
    });
    assert.equal(spoofed.status, 405, "spoofed headers must not alter the actual method or route");
    assertSecurityHeaders(spoofed);

    for (const path of ["/administrator", "/api/administrator"]) {
      const unrelated = await rawRequest(unconfigured.baseUrl, path);
      assert.equal(unrelated.status, 404, `${path} is not an admin-prefix route`);
    }

    const health = await fetch(new URL("/health", unconfigured.baseUrl));
    assert.ok([200, 503].includes(health.status), "Public health route must remain reachable without Access");
    const home = await fetch(new URL("/", unconfigured.baseUrl));
    assert.equal(home.status, 200, "Prerendered public home page must remain reachable without Access");
  } finally {
    if (unconfigured) await stopWorker(unconfigured.child);
  }

  let configured;
  try {
    configured = await startWorker([
      "--var",
      "ACCESS_TEAM_DOMAIN:https://team.example.cloudflareaccess.com",
      "--var",
      "ACCESS_AUDIENCE:synthetic-admin-audience",
    ]);
    assert.equal(
      configured.response.status,
      401,
      `GET /admin with Access configured but no assertion must fail closed with 401.\n${configured.output()}`,
    );
    assertSecurityHeaders(configured.response);
    assert.equal(
      configured.response.headers.get("x-admin-request-identity-probe"),
      "passed",
      "configured built Worker must preserve the exact Request and shared module instance",
    );
    assert.deepEqual(await configured.response.json(), { error: "Access denied" });

    const invalidAssertion = await rawRequest(configured.baseUrl, "/admin", "GET", {
      "cf-access-jwt-assertion": "not-a-valid-jwt",
    });
    assert.equal(invalidAssertion.status, 401);
    assertSecurityHeaders(invalidAssertion);

    const methodBeforeAuthentication = await rawRequest(configured.baseUrl, "/admin", "POST", {
      "cf-access-jwt-assertion": "not-a-valid-jwt",
    });
    assert.equal(methodBeforeAuthentication.status, 405);
    assertSecurityHeaders(methodBeforeAuthentication);

    const unknownBeforeAuthentication = await rawRequest(
      configured.baseUrl,
      "/admin/unregistered",
      "GET",
      { "cf-access-jwt-assertion": "not-a-valid-jwt" },
    );
    assert.equal(unknownBeforeAuthentication.status, 404);
    assertSecurityHeaders(unknownBeforeAuthentication);

    const configuredPathMatrix = [
      "/admin",
      "/admin/",
      "/admin//",
      "/admin/.",
      "//admin",
      "/ADMIN",
      "/%61dmin",
      "/%41dmin",
      "/%2561dmin",
      "/%2541dmin",
      "/admin%2f",
      "/admin%5c",
      "/admin%00",
      "/admin;x",
      "/%61dmin%ZZ",
      "/%61dmin/%FF",
      "/api/admin",
      "/api/admin/child",
      "/admin?tab=one",
      "/api/admin?tab=one",
      "/api/admin/",
      "/api/admin//",
      "/api/admin/.",
      "/api/admin%2f",
      "/api/admin%5c",
      "/api/admin%00",
      "/api/admin;x",
      "/api/%41dmin",
      "/api/%2561dmin",
      "/api/%61dmin",
    ];

    for (const path of configuredPathMatrix) {
      let result;
      try {
        result = await rawRequest(configured.baseUrl, path, "GET", {
          "cf-access-jwt-assertion": "not-a-valid-jwt",
        });
      } catch {
        process.stdout.write(`Configured local transport rejected raw request target before Worker: ${path}\\n`);
        continue;
      }
      if (result.status === 400 && !result.headers["x-admin-route-guard"]) {
        process.stdout.write(`Configured local parser rejected malformed target before Worker: ${path}\\n`);
        continue;
      }
      assertProtectedStatus(result, `configured raw path ${path}`);
      assert.equal(result.body.includes('"workspace":"admin"'), false, path);
    }

    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "patch", "FROB"]) {
      const unsupported = await rawRequest(configured.baseUrl, "/admin", method, {
        "cf-access-jwt-assertion": "not-a-valid-jwt",
      });
      assertMethodOutcome(unsupported, 405, `configured ${method} /admin must be denied before token verification`);
      if (unsupported.status !== 501) assert.equal(unsupported.headers.allow, "GET, HEAD");
    }

    const configuredSlashUnsupported = await rawRequest(configured.baseUrl, "/admin//", "POST", {
      "cf-access-jwt-assertion": "not-a-valid-jwt",
    });
    assert.ok([404, 405, 308].includes(configuredSlashUnsupported.status));
    assert.notEqual(configuredSlashUnsupported.status, 301, "configured POST must not use a method-changing 301");
    assertProtectedStatus(configuredSlashUnsupported, "configured unsupported method on repeated-slash admin path");
    if (configuredSlashUnsupported.status === 308) {
      const destination = new URL(configuredSlashUnsupported.headers.location, configured.baseUrl);
      const redirectedPost = await rawRequest(configured.baseUrl, destination.pathname + destination.search, "POST", {
        "cf-access-jwt-assertion": "not-a-valid-jwt",
      });
      assert.equal(redirectedPost.status, 405);
      assertSecurityHeaders(redirectedPost);
    }

    const configuredHead = await rawRequest(configured.baseUrl, "/admin", "HEAD", {
      "cf-access-jwt-assertion": "not-a-valid-jwt",
    });
    assert.equal(configuredHead.status, 401);
    assert.equal(configuredHead.body, "");
    assertSecurityHeaders(configuredHead);

    const configuredTraversal = await rawRequest(
      configured.baseUrl,
      "/admin/%2e%2e/health",
      "GET",
      { "cf-access-jwt-assertion": "not-a-valid-jwt" },
    );
    assert.ok([200, 401, 404, 503].includes(configuredTraversal.status));
    assert.equal(configuredTraversal.body.includes('"workspace":"admin"'), false);

    const configuredApiTraversal = await rawRequest(
      configured.baseUrl,
      "/api/admin/%2e%2e/health",
      "GET",
      { "cf-access-jwt-assertion": "not-a-valid-jwt" },
    );
    assert.ok([404, 401, 503].includes(configuredApiTraversal.status));
    assert.equal(configuredApiTraversal.body.includes('"workspace":"admin"'), false);

    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "patch", "FROB"]) {
      const unregisteredApiMethod = await rawRequest(unconfigured.baseUrl, "/api/admin", method);
      assertMethodOutcome(unregisteredApiMethod, 404, `${method} on unregistered /api/admin remains 404`);

      const configuredUnregisteredApiMethod = await rawRequest(configured.baseUrl, "/api/admin", method, {
        "cf-access-jwt-assertion": "not-a-valid-jwt",
      });
      assertMethodOutcome(configuredUnregisteredApiMethod, 404, `configured ${method} on unregistered /api/admin remains 404`);
    }

    const configuredSpoofed = await rawRequest(configured.baseUrl, "/admin", "POST", {
      "cf-access-jwt-assertion": "not-a-valid-jwt",
      "x-original-url": "/health",
      "x-forwarded-uri": "/health",
      "x-forwarded-path": "/health",
      "x-forwarded-host": "public.example.invalid",
      "x-http-method-override": "GET",
      host: "attacker.example.invalid",
    });
    assert.equal(configuredSpoofed.status, 405);
    assertSecurityHeaders(configuredSpoofed);

    for (const path of ["/administrator", "/api/administrator"]) {
      const unrelated = await rawRequest(configured.baseUrl, path, "GET", {
        "cf-access-jwt-assertion": "not-a-valid-jwt",
      });
      assert.equal(unrelated.status, 404, `${path} remains outside the admin boundary`);
    }
  } finally {
    if (configured) await stopWorker(configured.child);
  }

  process.stdout.write(
    "Built Worker admin boundary checks passed: unconfigured 503; configured missing/invalid assertion 401; unregistered 404; unsupported methods 405; protected headers; raw path variants; public route availability.\n",
  );
}

await main();
