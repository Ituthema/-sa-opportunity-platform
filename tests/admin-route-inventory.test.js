import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const repositoryRoot = process.cwd();
const checker = resolve(repositoryRoot, "scripts/check-admin-route-inventory.js");
const registrySource = readFileSync(
  resolve(repositoryRoot, "src/lib/auth/admin-route-registry.js"),
  "utf8",
);
const authorizationSource = readFileSync(
  resolve(repositoryRoot, "src/lib/auth/admin-authorization.js"),
  "utf8",
);

const baselineRoutes = [
  {
    pattern: "/",
    entrypoint: "src/pages/index.astro",
    origin: "project",
    type: "page",
    isPrerendered: true,
  },
  {
    pattern: "/health",
    entrypoint: "src/pages/health.ts",
    origin: "project",
    type: "endpoint",
    isPrerendered: false,
  },
  {
    pattern: "/admin",
    entrypoint: "src/pages/admin/index.ts",
    origin: "project",
    type: "endpoint",
    isPrerendered: false,
  },
];

function makeFixture({
  routes = baselineRoutes,
  registry = registrySource,
  manifest = null,
  assets = {},
  runWorkerFirst = ["/admin", "/admin/*", "/api/admin", "/api/admin/*"],
  htmlHandling = "none",
  adminRouteSource = 'export function GET() { return new Response("admin"); }',
  middlewareSource = "export const onRequest = async (_context, next) => next();",
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "admin-route-inventory-"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ type: "module" }));
  mkdirSync(join(root, ".astro"), { recursive: true });
  mkdirSync(join(root, "src/lib/auth"), { recursive: true });
  mkdirSync(join(root, "src/pages/admin"), { recursive: true });
  writeFileSync(join(root, "src/pages/admin/index.ts"), adminRouteSource);
  writeFileSync(join(root, "src/middleware.ts"), middlewareSource);
  mkdirSync(join(root, "dist"), { recursive: true });

  writeFileSync(join(root, "src/lib/auth/admin-route-registry.js"), registry);
  writeFileSync(join(root, "src/lib/auth/admin-authorization.js"), authorizationSource);
  writeFileSync(
    join(root, ".astro/admin-route-inventory.json"),
    manifest ?? JSON.stringify({
      formatVersion: 1,
      source: "astro:routes:resolved",
      routes,
    }),
  );
  writeFileSync(
    join(root, "wrangler.jsonc"),
    JSON.stringify({
      name: "fixture",
      assets: {
        directory: "./dist",
        binding: "ASSETS",
        run_worker_first: runWorkerFirst,
        html_handling: htmlHandling,
      },
    }),
  );
  writeFileSync(join(root, "dist/index.html"), "<main>public</main>");
  for (const [path, value] of Object.entries(assets)) {
    const target = join(root, "dist", path);
    mkdirSync(resolve(target, ".."), { recursive: true });
    writeFileSync(target, value);
  }
  return root;
}

function runChecker(root) {
  return spawnSync(process.execPath, [checker, "--root", root], {
    cwd: repositoryRoot,
    encoding: "utf8",
  });
}

function withFixture(options, callback) {
  const root = makeFixture(options);
  try {
    callback(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("route inventory checker accepts the complete explicit baseline", () => {
  withFixture({}, (root) => {
    const result = runChecker(root);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /3 routes, 2 route-method policies/);
  });
});

test("checker exits non-zero for an unregistered public-looking route", () => {
  withFixture({ routes: [...baselineRoutes, {
    pattern: "/dashboard",
    entrypoint: "src/pages/dashboard.astro",
    origin: "project",
    type: "page",
    isPrerendered: false,
  }] }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Unclassified Astro route/);
  });
});

test("checker exits non-zero for a prerendered protected admin route", () => {
  withFixture({ routes: baselineRoutes.map((route) =>
    route.pattern === "/admin" ? { ...route, isPrerendered: true } : route,
  ) }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /must not be prerendered/);
  });
});

test("checker exits non-zero for a static file under the protected admin prefix", () => {
  withFixture({ assets: { "admin/index.html": "<h1>private</h1>" } }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Protected admin static asset/);
  });
});

test("checker exits non-zero for an encoded static alias of a protected admin path", () => {
  withFixture({ assets: { "%61dmin/index.html": "<h1>private</h1>" } }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Protected admin static asset/);
  });
});

test("checker exits non-zero for an unknown permission", () => {
  const registry = registrySource.replaceAll(
    "admin.dashboard.view",
    "admin.unknown.permission",
  );
  withFixture({ registry }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unknown permission/);
  });
});

test("checker exits non-zero for a duplicate route-method policy", () => {
  const duplicate = `  Object.freeze({
    kind: "permission",
    path: "/admin",
    method: "GET",
    permission: "admin.dashboard.view",
  }),
`;
  const registry = registrySource.replace("\n]);", `\n${duplicate}]);`);
  withFixture({ registry }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Conflicting duplicate route-method policy/);
  });
});

test("checker exits non-zero for a corrupt route manifest", () => {
  withFixture({ manifest: "{broken json" }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not valid JSON/);
  });
});

test("checker exits non-zero for a missing route manifest", () => {
  withFixture({}, (root) => {
    rmSync(join(root, ".astro/admin-route-inventory.json"));
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
  });
});

test("checker exits non-zero when the route manifest path is unreadable as a file", () => {
  withFixture({}, (root) => {
    rmSync(join(root, ".astro/admin-route-inventory.json"));
    mkdirSync(join(root, ".astro/admin-route-inventory.json"));
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
  });
});

test("checker exits non-zero for an unsupported route manifest version", () => {
  withFixture({
    manifest: JSON.stringify({
      formatVersion: 2,
      source: "astro:routes:resolved",
      routes: baselineRoutes,
    }),
  }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unsupported, or empty/);
  });
});

test("checker exits non-zero for an unclassified Astro Actions route", () => {
  withFixture({ routes: [...baselineRoutes, {
    pattern: "/_actions/submit",
    entrypoint: "astro:actions",
    origin: "internal",
    type: "endpoint",
    isPrerendered: false,
  }] }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Unclassified Astro route/);
  });
});

test("checker explicitly classifies Astro internal 404 and image routes", () => {
  withFixture({ routes: [...baselineRoutes,
    {
      pattern: "/404",
      entrypoint: "astro:404",
      origin: "internal",
      type: "page",
      isPrerendered: false,
    },
    {
      pattern: "/_image",
      entrypoint: "astro:image",
      origin: "internal",
      type: "endpoint",
      isPrerendered: false,
    },
  ] }, (root) => {
    const result = runChecker(root);
    assert.equal(result.status, 0, result.stderr || result.stdout);
  });
});

test("checker explicitly classifies Astro server-islands infrastructure as internal", () => {
  withFixture({ routes: [...baselineRoutes, {
    pattern: "/_server-islands/[name]",
    entrypoint: "astro:server-islands",
    origin: "internal",
    type: "endpoint",
    isPrerendered: false,
  }] }, (root) => {
    const result = runChecker(root);
    assert.equal(result.status, 0, result.stderr || result.stdout);
  });
});

test("checker rejects Astro Actions in the admin route dependency graph", () => {
  withFixture({
    adminRouteSource: 'import { actions } from "astro:actions"; export const GET = () => new Response(String(actions));',
  }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not permitted in admin route dependencies/);
  });
});

test("checker rejects server islands in the admin route dependency graph", () => {
  withFixture({
    adminRouteSource: '<Component server:defer />',
  }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not permitted in admin route dependencies/);
  });
});

test("checker rejects rewrites in the admin request boundary", () => {
  withFixture({
    middlewareSource: 'export const onRequest = (context, next) => context.rewrite("/admin");',
  }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not permitted in admin route dependencies/);
  });
});

test("checker rejects automatic HTML redirects that can run before protected middleware", () => {
  withFixture({ htmlHandling: "auto-trailing-slash" }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /html_handling=none/);
  });
});

test("checker exits non-zero when Worker-first static routing is not configured", () => {
  withFixture({ runWorkerFirst: ["/api/*"] }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /run the Worker first/);
  });
});

test("checker exits non-zero when redirects reference a protected path", () => {
  withFixture({ assets: { "_redirects": "/public /admin/index.html 302\n" } }, (root) => {
    const result = runChecker(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Protected path referenced by _redirects/);
  });
});
