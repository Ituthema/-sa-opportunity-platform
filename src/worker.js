import { handle } from "@astrojs/cloudflare/handler";
import {
  beginAdminRequestProbe,
  hasAdminMiddlewareObserved,
} from "./lib/auth/admin-response-evidence.js";

const PROTECTED_HEADERS = Object.freeze({
  "cache-control": "private, no-store",
  "content-type": "application/json; charset=utf-8",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "x-admin-route-guard": "enforced",
});

function unavailable(method) {
  return new Response(
    method === "HEAD" ? null : JSON.stringify({ error: "Service unavailable" }),
    { status: 503, headers: PROTECTED_HEADERS },
  );
}

export default {
  async fetch(request, env, executionContext) {
    // This exact-path selection is only the first identity/module-sharing
    // probe. The complete raw-target classifier and outer route/method policy
    // are implemented only after the built-Worker proof succeeds.
    let pathname;
    try {
      pathname = new URL(request.url).pathname;
    } catch {
      return handle(request, env, executionContext);
    }

    if (pathname !== "/admin" && pathname !== "/admin/") {
      return handle(request, env, executionContext);
    }

    let probeToken;
    try {
      probeToken = beginAdminRequestProbe(request);
    } catch {
      return unavailable(request.method);
    }

    let response;
    try {
      response = await handle(request, env, executionContext);
    } catch {
      return unavailable(request.method);
    }

    // A match proves both that middleware saw the exact Request instance
    // passed to the public adapter handler and that both bundles share this
    // module-scoped WeakMap instance. No response header is used as proof.
    if (!hasAdminMiddlewareObserved(request, probeToken)) {
      return unavailable(request.method);
    }

    const headers = new Headers(response.headers);
    // Wrangler's local smoke test opts into this diagnostic only. It is not
    // an authorization signal and is absent from the normal Worker config.
    if (env?.ADMIN_REQUEST_PROBE === "enabled") {
      headers.set("x-admin-request-identity-probe", "passed");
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
