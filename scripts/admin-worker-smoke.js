import assert from "node:assert/strict";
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

    return { child, response, output: () => output };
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
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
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
    assert.deepEqual(await unconfigured.response.json(), { error: "Access denied" });

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const unsupported = await fetch(unconfigured.response.url, { method });
      assert.ok(
        unsupported.status >= 400 && unsupported.status < 500,
        `${method} /admin must not expose an unimplemented mutation route (received ${unsupported.status}).`,
      );
    }

    const nested = await fetch(new URL("/admin/unimplemented-child", unconfigured.response.url));
    assert.equal(
      nested.status,
      404,
      `Unimplemented nested admin paths must remain unavailable (received ${nested.status}).`,
    );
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
      `GET /admin with synthetic Access configuration but no assertion must fail closed with 401.\n${configured.output()}`,
    );
    assertSecurityHeaders(configured.response);
    assert.deepEqual(await configured.response.json(), { error: "Access denied" });
  } finally {
    if (configured) await stopWorker(configured.child);
  }

  process.stdout.write("Built Worker admin route smoke checks passed (503 unconfigured; 401 configured without assertion; unsupported methods and nested paths unavailable).\n");
}

await main();
