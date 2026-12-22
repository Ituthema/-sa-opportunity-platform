import { readFile, readdir, stat } from "node:fs/promises";
import { resolve, relative, sep, dirname } from "node:path";
import { pathToFileURL } from "node:url";

function fail(message) {
  throw new Error(message);
}

function parseJsonc(value, label) {
  const withoutLineComments = value.replace(/^\s*\/\/.*$/gm, "");
  const withoutTrailingCommas = withoutLineComments.replace(/,\s*([}\]])/g, "$1");
  try {
    return JSON.parse(withoutTrailingCommas);
  } catch {
    fail(`${label} is not valid JSON/JSONC`);
  }
}

function isProtectedPattern(value) {
  return typeof value === "string" && (
    value === "/admin" ||
    value.startsWith("/admin/") ||
    value === "/api/admin" ||
    value.startsWith("/api/admin/")
  );
}

function staticPathCandidates(value) {
  const raw = String(value).replaceAll(String.fromCharCode(92), "/");
  let withoutLeadingSlash = raw;
  while (withoutLeadingSlash.startsWith("/")) withoutLeadingSlash = withoutLeadingSlash.slice(1);
  const initial = `/${withoutLeadingSlash}`;
  const candidates = new Set();
  let current = initial;

  for (let depth = 0; depth < 8; depth += 1) {
    candidates.add(current);
    let decoded;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      decoded = current.replace(/%([0-7][0-9a-f])/gi, (_match, hex) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      );
    }
    if (decoded === current) break;
    current = decoded;
  }

  candidates.add(current);
  return [...candidates].map((candidate) => {
    let pathOnly = candidate.split(/[?#]/, 1)[0];
    const wildcardIndex = pathOnly.indexOf("*");
    if (wildcardIndex >= 0) pathOnly = pathOnly.slice(0, wildcardIndex);
    const segments = [];
    for (const rawSegment of pathOnly.replaceAll(String.fromCharCode(92), "/").split("/")) {
      const segment = rawSegment
        .split(";", 1)[0]
        .replaceAll(String.fromCharCode(0), "")
        .replace(/%(?![0-9a-f]{2})[^/]*$/i, "")
        .toLowerCase();
      if (!segment || segment === ".") continue;
      if (segment === "..") {
        segments.pop();
        continue;
      }
      segments.push(segment === "admin.html" ? "admin" : segment);
    }
    return `/${segments.join("/")}`;
  });
}

function isProtectedAssetPath(value) {
  return staticPathCandidates(value).some((path) =>
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path === "/api/admin" ||
    path.startsWith("/api/admin/"),
  );
}

async function listFiles(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = resolve(directory, entry.name);
    if (entry.isDirectory()) result.push(...await listFiles(fullPath));
    else if (entry.isFile()) result.push(fullPath);
    else fail(`Unsupported filesystem entry in bound assets directory: ${fullPath}`);
  }
  return result;
}

async function validateStaticAssets(root, wranglerConfig) {
  const assets = wranglerConfig.assets;
  if (!assets || typeof assets.directory !== "string" || assets.directory.trim() === "") {
    fail("wrangler.jsonc must declare assets.directory");
  }

  if (assets.html_handling !== "none") {
    fail("Workers Static Assets must disable automatic HTML redirects with html_handling=none");
  }

  const workerFirst = assets.run_worker_first;
  const requiredPatterns = ["/admin", "/admin/*", "/api/admin", "/api/admin/*"];
  if (workerFirst !== true && (
    !Array.isArray(workerFirst) ||
    !requiredPatterns.every((pattern) => workerFirst.includes(pattern))
  )) {
    fail("Workers Static Assets must run the Worker first for both admin roots and all nested admin paths");
  }

  const assetsDirectory = resolve(root, assets.directory);
  const directoryInfo = await stat(assetsDirectory).catch(() => null);
  if (!directoryInfo?.isDirectory()) {
    fail(`Configured Static Assets directory does not exist: ${relative(root, assetsDirectory)}`);
  }

  const files = await listFiles(assetsDirectory);
  for (const file of files) {
    const assetPath = relative(assetsDirectory, file).split(sep).join("/");
    if (isProtectedAssetPath(assetPath)) {
      fail(`Protected admin static asset emitted into bound assets directory: ${assetPath}`);
    }

    const basename = assetPath.split("/").at(-1);
    if (basename === "_redirects") {
      const contents = await readFile(file, "utf8");
      for (const [index, line] of contents.split(/\r?\n/).entries()) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const [source, destination] = trimmed.split(/\s+/);
        if (isProtectedAssetPath(source) || isProtectedAssetPath(destination)) {
          fail(`Protected path referenced by _redirects at line ${index + 1}`);
        }
      }
    }

    if (basename === "_headers") {
      const contents = await readFile(file, "utf8");
      for (const [index, line] of contents.split(/\r?\n/).entries()) {
        const trimmed = line.trim();
        if (trimmed.startsWith("/") && isProtectedAssetPath(trimmed.split(/\s+/)[0])) {
          fail(`Protected path referenced by _headers at line ${index + 1}`);
        }
      }
    }
  }

  return { assetsDirectory, files };
}

async function resolveLocalImport(importer, specifier) {
  if (!specifier.startsWith(".")) return null;
  const base = resolve(dirname(importer), specifier);
  const candidates = [
    base,
    `${base}.js`,
    `${base}.ts`,
    `${base}.mjs`,
    `${base}.astro`,
    `${base}.tsx`,
    `${base}.jsx`,
    resolve(base, "index.js"),
    resolve(base, "index.ts"),
    resolve(base, "index.astro"),
  ];
  for (const candidate of candidates) {
    const info = await stat(candidate).catch(() => null);
    if (info?.isFile()) return candidate;
  }
  fail(`Cannot resolve admin-route local import ${specifier} from ${relative(process.cwd(), importer)}`);
}

async function validateNoAdminFrameworkDispatch(root, inventory) {
  const protectedRoutes = inventory.routes.filter((route) => isProtectedPattern(route.pattern));
  const pending = [resolve(root, "src/middleware.ts")];

  for (const route of protectedRoutes) {
    if (typeof route.entrypoint !== "string" || route.entrypoint.startsWith("astro:")) {
      fail(`Protected route has no inspectable project entrypoint: ${route.pattern}`);
    }
    pending.push(resolve(root, route.entrypoint));
  }

  const visited = new Set();
  const importPattern = /(?:from\s*|import\s*\(\s*|import\s*)["']([^"']+)["']/g;

  while (pending.length > 0) {
    const file = pending.pop();
    if (visited.has(file)) continue;
    visited.add(file);

    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) fail(`Protected route dependency is missing: ${relative(root, file)}`);
    const source = await readFile(file, "utf8");
    if (source.includes("astro:actions") || source.includes("server:defer") || /rewrite\s*\(/.test(source)) {
      fail(`Astro Actions, server islands and rewrite() are not permitted in admin route dependencies: ${relative(root, file)}`);
    }

    importPattern.lastIndex = 0;
    for (const match of source.matchAll(importPattern)) {
      const specifier = match[1] ?? match[2];
      if (specifier?.startsWith(".")) {
        const imported = await resolveLocalImport(file, specifier);
        if (imported) pending.push(imported);
      }
    }
  }
}

export async function validateAdminRouteInventory(root = process.cwd()) {
  const registryPath = resolve(root, "src/lib/auth/admin-route-registry.js");
  const authorizationPath = resolve(root, "src/lib/auth/admin-authorization.js");
  const inventoryPath = resolve(root, ".astro/admin-route-inventory.json");
  const wranglerPath = resolve(root, "wrangler.jsonc");

  const registryUrl = pathToFileURL(registryPath);
  registryUrl.searchParams.set("inventory-check", String(Date.now()));
  const authorizationUrl = pathToFileURL(authorizationPath);
  authorizationUrl.searchParams.set("inventory-check", String(Date.now()));

  const [registry, authorization, inventoryText, wranglerText] = await Promise.all([
    import(registryUrl.href),
    import(authorizationUrl.href),
    readFile(inventoryPath, "utf8"),
    readFile(wranglerPath, "utf8"),
  ]);

  const inventory = parseJsonc(inventoryText, "Astro route inventory");
  const wranglerConfig = parseJsonc(wranglerText, "wrangler.jsonc");
  if (
    inventory?.formatVersion !== 1 ||
    inventory?.source !== "astro:routes:resolved" ||
    !Array.isArray(inventory.routes) ||
    inventory.routes.length === 0
  ) {
    fail("Astro route inventory is missing, unsupported, or empty");
  }

  const policies = registry.ADMIN_ROUTE_POLICIES;
  const publicRoutes = registry.PUBLIC_ROUTE_ALLOWLIST;
  const internalRoutes = registry.PUBLIC_INTERNAL_ROUTE_ALLOWLIST;
  const permissions = authorization.ADMIN_PERMISSION_NAMES;
  if (!Array.isArray(policies) || !Array.isArray(publicRoutes) ||
      !Array.isArray(internalRoutes) || !Array.isArray(permissions)) {
    fail("Admin route registry or authoritative permission list is unavailable");
  }

  process.stdout.write(`Astro resolved route inventory (${inventory.source}):\n${inventory.routes.map((route) => `- ${route.pattern} [${route.origin}/${route.type}; prerendered=${route.isPrerendered}]`).join("\n")}\n`);

  const policyKeys = new Set();
  const policyPaths = new Set();
  for (const policy of policies) {
    if (
      policy?.kind !== "permission" ||
      !isProtectedPattern(policy.path) ||
      typeof policy.method !== "string" ||
      !["GET", "HEAD"].includes(policy.method) ||
      typeof policy.permission !== "string" ||
      !permissions.includes(policy.permission)
    ) {
      fail(`Invalid admin route policy or unknown permission: ${JSON.stringify(policy)}`);
    }
    const key = `${policy.method} ${policy.path}`;
    if (policyKeys.has(key)) fail(`Conflicting duplicate route-method policy: ${key}`);
    policyKeys.add(key);
    policyPaths.add(policy.path);
  }

  const routePatterns = new Set();
  for (const route of inventory.routes) {
    if (
      !route ||
      typeof route.pattern !== "string" ||
      !route.pattern.startsWith("/") ||
      typeof route.entrypoint !== "string" ||
      typeof route.origin !== "string" ||
      typeof route.isPrerendered !== "boolean"
    ) {
      fail("Astro route inventory contains an incomplete or unsupported route record");
    }

    if (routePatterns.has(route.pattern)) {
      fail(`Duplicate route pattern in Astro inventory: ${route.pattern}`);
    }
    routePatterns.add(route.pattern);

    if (isProtectedPattern(route.pattern)) {
      if (route.isPrerendered) {
        fail(`Protected admin route must not be prerendered: ${route.pattern}`);
      }
      if (!policyPaths.has(route.pattern)) {
        fail(`Protected admin route has no route-method permission policy: ${route.pattern}`);
      }
      continue;
    }

    if (publicRoutes.includes(route.pattern) || internalRoutes.includes(route.pattern)) {
      continue;
    }

    fail(`Unclassified Astro route; add an explicit reviewed public/admin classification: ${route.pattern}`);
  }

  for (const policyPath of policyPaths) {
    if (!routePatterns.has(policyPath)) {
      fail(`Admin route policy does not correspond to a generated route: ${policyPath}`);
    }
  }

  await validateNoAdminFrameworkDispatch(root, inventory);

  const { assetsDirectory, files } = await validateStaticAssets(root, wranglerConfig);
  return {
    routeCount: inventory.routes.length,
    policyCount: policies.length,
    assetsDirectory: relative(root, assetsDirectory) || ".",
    assetFileCount: files.length,
    manifestSource: inventory.source,
  };
}

async function main() {
  const args = process.argv.slice(2);
  let root = process.cwd();
  if (args.length > 0) {
    if (args.length !== 2 || args[0] !== "--root") {
      fail("Usage: node scripts/check-admin-route-inventory.js [--root <directory>]");
    }
    root = resolve(args[1]);
  }

  const result = await validateAdminRouteInventory(root);
  process.stdout.write(
    `Admin route inventory passed: ${result.routeCount} routes, ${result.policyCount} route-method policies; source=${result.manifestSource}; Static Assets=${result.assetsDirectory} (${result.assetFileCount} files).\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`Admin route inventory failed closed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
