import { handle } from "@astrojs/cloudflare/handler";
import { isProtectedAdminPath } from "./lib/auth/admin-path-classifier.js";
import {
  beginAdminRequestProbe,
  getAdminResponseEvidence,
} from "./lib/auth/admin-response-evidence.js";

const PROTECTED_HEADERS = Object.freeze({
  "cache-control": "private, no-store",
  "content-type": "application/json; charset=utf-8",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow, noarchive",
  // Consistency/debugging signal only. The private WeakMap evidence below is
  // the wrapper's proof; this response header is never treated as authority.
  "x-admin-route-guard": "enforced",
});

function extractWorkerVisiblePath(requestUrl) {
  if (typeof requestUrl !== "string") return null;
  const schemeEnd = requestUrl.indexOf("://");
  if (schemeEnd <= 0) return null;

  const authorityStart = schemeEnd + 3;
  let pathStart = -1;
  for (let index = authorityStart; index < requestUrl.length; index += 1) {
    const character = requestUrl[index];
    if (character === "/") {
      pathStart = index;
      break;
    }
    if (character === "?" || character === "#") return "/";
  }

  if (pathStart === -1) return "/";
  let pathEnd = requestUrl.length;
  for (const delimiter of ["?", "#"]) {
    const index = requestUrl.indexOf(delimiter, pathStart);
    if (index !== -1 && index < pathEnd) pathEnd = index;
  }
  return requestUrl.slice(pathStart, pathEnd) || "/";
}

function outerResponse(status, message, method, extraHeaders = {}) {
  const headers = new Headers(PROTECTED_HEADERS);
  for (const [name, value] of Object.entries(extraHeaders)) {
    headers.set(name, value);
  }
  return new Response(
    method === "HEAD" ? null : JSON.stringify({ error: message }),
    { status, headers },
  );
}

function withLocalProbeDiagnostics(response, env, rawPath, method) {
  if (env?.ADMIN_REQUEST_PROBE !== "enabled") return response;
  const headers = new Headers(response.headers);
  const safePath = typeof rawPath === "string"
    ? rawPath.replace(/[\\u0000-\\u001f\\u007f]/g, "?").slice(0, 2048)
    : "invalid";
  headers.set("x-admin-worker-visible-path", safePath);
  return new Response(method === "HEAD" ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isEvidenceConsistent(evidence, response) {
  if (!evidence || evidence.status !== response.status) return false;
  if (evidence.outcome !== "allowed" && evidence.outcome !== "denied") return false;

  const { status, outcome } = evidence;
  if (status >= 200 && status < 300) return outcome === "allowed";
  if (status === 401 || status === 403 || status === 405) return outcome === "denied";
  if (status === 404 || status === 503) return true;
  return false;
}

function hasRequiredProtectedHeaders(response) {
  const expected = {
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex, nofollow, noarchive",
    "x-admin-route-guard": "enforced",
  };
  return Object.entries(expected).every(([name, value]) =>
    response.headers.get(name) === value,
  );
}

export function createOuterAdminWorker({ adapterHandler = handle } = {}) {
  if (typeof adapterHandler !== "function") {
    throw new TypeError("Outer admin Worker requires the public Astro adapter handler");
  }

  return {
    async fetch(request, env, executionContext) {
      const rawPath = extractWorkerVisiblePath(request.url);
      const protectedPath = rawPath === null || isProtectedAdminPath(rawPath);

      // Public requests are passed to the adapter unchanged.
      if (!protectedPath) {
        const publicResponse = await adapterHandler(request, env, executionContext);
        return withLocalProbeDiagnostics(
          publicResponse,
          env,
          rawPath,
          request.method,
        );
      }

      // The only currently registered protected pass-through forms.
      if (rawPath !== "/admin" && rawPath !== "/admin/") {
        return withLocalProbeDiagnostics(
          outerResponse(404, "Not found", request.method),
          env,
          rawPath,
          request.method,
        );
      }

      // Enforce the route/method policy before Astro's origin check, routing,
      // trailing-slash handling, static handling or any authentication work.
      if (request.method !== "GET" && request.method !== "HEAD") {
        return withLocalProbeDiagnostics(
          outerResponse(405, "Method not allowed", request.method, {
            allow: "GET, HEAD",
          }),
          env,
          rawPath,
          request.method,
        );
      }

      let probeToken;
      try {
        probeToken = beginAdminRequestProbe(request);
      } catch {
        return withLocalProbeDiagnostics(
          outerResponse(503, "Service unavailable", request.method),
          env,
          rawPath,
          request.method,
        );
      }

      let response;
      try {
        response = await adapterHandler(request, env, executionContext);
      } catch {
        return withLocalProbeDiagnostics(
          outerResponse(503, "Service unavailable", request.method),
          env,
          rawPath,
          request.method,
        );
      }

      if (!(response instanceof Response)) {
        return withLocalProbeDiagnostics(
          outerResponse(503, "Service unavailable", request.method),
          env,
          rawPath,
          request.method,
        );
      }

      const evidence = getAdminResponseEvidence(request, probeToken);
      const isRedirect = response.status >= 300 && response.status < 400;
      if (
        isRedirect ||
        !isEvidenceConsistent(evidence, response) ||
        !hasRequiredProtectedHeaders(response)
      ) {
        return withLocalProbeDiagnostics(
          outerResponse(503, "Service unavailable", request.method),
          env,
          rawPath,
          request.method,
        );
      }

      const headers = new Headers(response.headers);
      // Local smoke tests opt into this diagnostic. It is not an authorization
      // signal and is absent from the normal Worker configuration.
      if (env?.ADMIN_REQUEST_PROBE === "enabled") {
        headers.set("x-admin-request-identity-probe", "passed");
        headers.set("x-admin-worker-visible-path", rawPath);
      }

      return new Response(
        request.method === "HEAD" ? null : response.body,
        {
          status: response.status,
          statusText: response.statusText,
          headers,
        },
      );
    },
  };
}

export default createOuterAdminWorker();
