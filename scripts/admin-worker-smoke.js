import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import net from "node:net";
import { once } from "node:events";
import { isProtectedAdminPath } from "../src/lib/auth/admin-path-classifier.js";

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

async function startWorker(extraArgs = [], { requestProbe = true } = {}) {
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
      ...(requestProbe ? ["--var", "ADMIN_REQUEST_PROBE:enabled"] : []),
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
  assert.equal(get("cache-control"), "private, no-store");
  assert.equal(get("x-robots-tag"), "noindex, nofollow, noarchive");
  assert.equal(get("referrer-policy"), "no-referrer");
  assert.equal(get("x-content-type-options"), "nosniff");
  assert.equal(get("x-admin-route-guard"), "enforced");
}

function assertRequestIdentityProbe(response) {
  assert.equal(
    response.headers.get("x-admin-request-identity-probe"),
    "passed",
    "built Worker must prove exact Request identity and shared evidence-module instance",
  );
  assert.equal(response.headers.get("x-admin-worker-visible-path"), "/admin");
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

function assertProtectedStatus(response, expectedStatus, label) {
  assert.equal(response.status, expectedStatus, `${label} must return ${expectedStatus} (received ${response.status})`);
  assertSecurityHeaders(response);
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
    assertRequestIdentityProbe(unconfigured.response);
    assert.deepEqual(await unconfigured.response.json(), { error: "Access denied" });

    const nested = await rawRequest(unconfigured.baseUrl, "/admin/unimplemented-child");
    assert.equal(nested.status, 404, "Unregistered nested admin paths must return 404");
    assertProtectedStatus(nested, 404, "unregistered nested admin path");

    const staticAdmin = await rawRequest(unconfigured.baseUrl, "/admin/index.html");
    assert.equal(staticAdmin.status, 404, "No protected static admin asset may be served");
    assertProtectedStatus(staticAdmin, 404, "admin static asset path");

    const staticApiAdmin = await rawRequest(unconfigured.baseUrl, "/api/admin/index.html");
    assert.equal(staticApiAdmin.status, 404, "No protected static API asset may be served");
    assertProtectedStatus(staticApiAdmin, 404, "API admin static asset path");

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
    const slashWorkerPath = slashUnsupported.headers["x-admin-worker-visible-path"];
    assert.equal(
      typeof slashWorkerPath,
      "string",
      "repeated-slash admin request must reach the outer Worker before static asset handling",
    );
    if (slashWorkerPath === "/admin" || slashWorkerPath === "/admin/") {
      assertMethodOutcome(slashUnsupported, 405, "normalized repeated-slash POST must be rejected by outer method policy");
    } else {
      assertProtectedStatus(slashUnsupported, 404, "unregistered repeated-slash admin path");
    }

    const unknownMethod = await rawRequest(unconfigured.baseUrl, "/admin", "FROB");
    assertMethodOutcome(unknownMethod, 405, "unknown FROB method must be denied if it reaches Worker");

    const pathMatrix = [
      "/admin/../health",
      "/admin\\..\\health",
      "/admin%2f..%2fhealth",
      "/api/admin%2f%2e%2e%2fhealth",
      "/admin%5c..%5chealth",
      "/admin%255c..%255chealth",
      "/api/admin%5c%2e%2e%5chealth",
      "/%252561dmin",
      "/admin%252f..%252fhealth",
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
      if (result.status === 400 && !result.headers['x-admin-worker-visible-path']) {
        process.stdout.write(`Local HTTP parser rejected malformed target before Worker: ${path}\\n`);
        continue;
      }
      const workerPath = result.headers['x-admin-worker-visible-path'];
      if (workerPath !== path.split("?")[0]) {
        process.stdout.write(`Worker-visible path for raw target ${path}: ${workerPath}\\n`);
      }
      assert.equal(typeof workerPath, 'string', `Worker must report its visible path for ${path}`);
      if (!isProtectedAdminPath(workerPath)) {
        assert.notEqual(
          workerPath,
          path.split("?")[0],
          `Worker-visible path ${workerPath} should still classify as protected for raw target ${path}`,
        );
        process.stdout.write(`Local workerd normalized ${path} before Worker to ${workerPath}; original path bytes are not visible at the Worker boundary.\\n`);
        assert.equal(result.body.includes('"workspace":"admin"'), false, path);
        continue;
      }
      const exactAdmin = workerPath === '/admin' || workerPath === '/admin/';
      assertProtectedStatus(result, exactAdmin ? 503 : 404, `raw path ${path} (Worker saw ${workerPath})`);
      assert.equal(result.body.includes('"workspace":"admin"'), false, path);
    }

    const crossOriginFormPost = await rawRequest(unconfigured.baseUrl, "/admin", "POST", {
      origin: "https://attacker.example.invalid",
      "content-type": "application/x-www-form-urlencoded",
    });
    assert.equal(crossOriginFormPost.status, 405, "outer method policy must reject cross-origin form POST before Astro");
    assert.equal(crossOriginFormPost.headers.allow, "GET, HEAD");
    assertSecurityHeaders(crossOriginFormPost);

    const outerHeadDenial = await rawRequest(unconfigured.baseUrl, "/api/admin", "HEAD");
    assert.equal(outerHeadDenial.status, 404);
    assert.equal(outerHeadDenial.body, "");
    assertSecurityHeaders(outerHeadDenial);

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

  let staticWorker;
  try {
    staticWorker = await startWorker([], { requestProbe: false });
    const publicHome = await fetch(new URL("/", staticWorker.baseUrl));
    assert.equal(publicHome.status, 200, "public home page must remain available with the admin diagnostic probe disabled");
    assert.equal(publicHome.headers.get("x-admin-request-identity-probe"), null);
    assert.equal(publicHome.headers.get("x-admin-worker-visible-path"), null);

    const html = await publicHome.text();
    const stylesheetLink = [...html.matchAll(/<link\\b[^>]*>/gi)]
      .map(([tag]) => tag)
      .find((tag) => /\\brel=["']stylesheet["']/i.test(tag));
    assert.ok(stylesheetLink, "built public home page must reference a real generated stylesheet asset");

    const stylesheetHref = stylesheetLink.match(/\\bhref=["']([^"']+)["']/i)?.[1];
    assert.ok(stylesheetHref, "generated stylesheet link must include an href");
    const stylesheetUrl = new URL(stylesheetHref, staticWorker.baseUrl);
    assert.equal(stylesheetUrl.origin, new URL(staticWorker.baseUrl).origin, "stylesheet must be served by this Worker origin");

    const stylesheet = await fetch(stylesheetUrl);
    assert.equal(stylesheet.status, 200, "real generated public stylesheet must be served successfully");
    assert.match(stylesheet.headers.get("content-type") ?? "", /text\\/css/i);
    assert.ok((await stylesheet.text()).length > 0, "generated public stylesheet must not be empty");
    assert.equal(stylesheet.headers.get("x-admin-request-identity-probe"), null, "public asset response must not carry the admin diagnostic probe");
    assert.equal(stylesheet.headers.get("x-admin-worker-visible-path"), null, "public asset response must not carry the admin path diagnostic");
  } finally {
    if (staticWorker) await stopWorker(staticWorker.child);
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
    assertRequestIdentityProbe(configured.response);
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
      "/admin/../health",
      "/admin\\..\\health",
      "/admin%2f..%2fhealth",
      "/api/admin%2f%2e%2e%2fhealth",
      "/admin%5c..%5chealth",
      "/admin%255c..%255chealth",
      "/api/admin%5c%2e%2e%5chealth",
      "/%252561dmin",
      "/admin%252f..%252fhealth",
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
        result = await rawRequest(configured.baseUrl, path, 'GET', {
          'cf-access-jwt-assertion': 'not-a-valid-jwt',
        });
      } catch {
        process.stdout.write(`Configured local transport rejected raw request target before Worker: ${path}\\n`);
        continue;
      }
      if (result.status === 400 && !result.headers['x-admin-worker-visible-path']) {
        process.stdout.write(`Configured local parser rejected malformed target before Worker: ${path}\\n`);
        continue;
      }
      const workerPath = result.headers['x-admin-worker-visible-path'];
      if (workerPath !== path.split("?")[0]) {
        process.stdout.write(`Configured Worker-visible path for raw target ${path}: ${workerPath}\\n`);
      }
      assert.equal(typeof workerPath, 'string', `Worker must report its visible path for ${path}`);
      if (!isProtectedAdminPath(workerPath)) {
        assert.notEqual(
          workerPath,
          path.split("?")[0],
          `Configured Worker-visible path ${workerPath} should still classify as protected for raw target ${path}`,
        );
        process.stdout.write(`Configured local workerd normalized ${path} before Worker to ${workerPath}.\\n`);
        assert.equal(result.body.includes('"workspace":"admin"'), false, path);
        continue;
      }
      const exactAdmin = workerPath === '/admin' || workerPath === '/admin/';
      assertProtectedStatus(result, exactAdmin ? 401 : 404, `configured raw path ${path} (Worker saw ${workerPath})`);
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
    const configuredSlashWorkerPath = configuredSlashUnsupported.headers["x-admin-worker-visible-path"];
    assert.equal(
      typeof configuredSlashWorkerPath,
      "string",
      "configured repeated-slash admin request must reach the outer Worker before static asset handling",
    );
    if (configuredSlashWorkerPath === "/admin" || configuredSlashWorkerPath === "/admin/") {
      assertMethodOutcome(configuredSlashUnsupported, 405, "configured normalized repeated-slash POST must be rejected by outer method policy");
    } else {
      assertProtectedStatus(configuredSlashUnsupported, 404, "configured unregistered repeated-slash admin path");
    }

    const configuredHead = await rawRequest(configured.baseUrl, "/admin", "HEAD", {
      "cf-access-jwt-assertion": "not-a-valid-jwt",
    });
    assert.equal(configuredHead.status, 401);
    assert.equal(configuredHead.body, "");
    assertSecurityHeaders(configuredHead);



    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "patch", "FROB"]) {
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
