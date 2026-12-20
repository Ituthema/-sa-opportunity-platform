# Admin Authentication and Authorisation Security Test Audit

- **Task:** [Issue #71](https://github.com/Ituthema/-sa-opportunity-platform/issues/71) — ADMIN-AUTHORIZATION-SECURITY-TEST-AUDIT
- **Implementation owner:** ChatGPT
- **Independent reviewer:** Claude (read-only; exact final-head review required)
- **Audit baseline:** `main@b4223465c1e949daf91be4a4a9bf9c135c55913b`
- **Date:** 2026-12-20
- **Status:** Static audit completed; additional built-Worker route-boundary smoke checks submitted for CI. Exact-head CI and Claude review pending.

## 1. Route inventory and permission matrix

The tracked application tree at the audit baseline contains one admin route and no nested admin pages or `/api/admin/*` endpoints.

| Route | Method | Handler | Required local permission | State-changing |
|---|---|---|---|---|
| `/admin` | GET only | `src/pages/admin/index.ts` → `createAdminGetHandler` → `requireAdminPermission` | `admin.dashboard.view` | No |

The route returns a minimal authenticated-workspace response. It is not a complete admin interface. No provisioning, editorial mutation, account-management, or audit-write endpoint was found in the tracked route tree.

The exported Astro route exposes only `GET`. Since no state-changing route exists, CSRF protection is not currently applicable to this route. Any future state-changing admin endpoint must receive a separate method, Origin/CSRF, permission and audit-control review before implementation.

## 2. Authentication and authorisation trust chain

1. Read only the signed `Cf-Access-Jwt-Assertion` request header. The unsigned email header is not an authentication fallback.
2. Validate configured team domain and audience. The team domain must be HTTPS and under the `.cloudflareaccess.com` suffix, without a port, credentials, path, query or fragment.
3. Verify the JWT with `jose`, RS256 only, configured issuer and audience, expiry/not-before validation and five-second clock tolerance. The assertion is capped at 16,384 characters. Production JWKS are resolved from the configured issuer's Access certificates endpoint.
4. Require a non-empty subject, non-empty email claim within the 254-character bound, and numeric expiry. The provider email is normalised for metadata only; it is not used as the local identity key.
5. Map the verified issuer and subject to one local `admin_users` row using bound SQL parameters. Require exact issuer/subject equality, active status, a recognised local role and a non-empty local ID.
6. Evaluate the fixed server-side permission matrix. External JWT role claims and browser-supplied roles are ignored.
7. Return only an allow/deny result to the route. Internal denial reasons, local admin ID and role are not returned to the browser.

### Role matrix

The implementation defines three roles: Owner, Editor and Reviewer. The existing unit test iterates every one of the 13 defined permissions across all three roles. Unknown roles and permissions are denied.

## 3. Data access and failure handling

- The admin authorisation path contains one read query against `admin_users`; issuer and subject are bound as `?1` and `?2`.
- No email-based account matching or client-supplied role is used.
- Missing database binding, D1 query failure and verifier exceptions fail closed.
- The shared gate logs only the fixed marker `[admin-gate] unavailable`; it does not log tokens, claims, database exception text or secrets.
- The route returns a generic `Access denied` body for 401, 403 and 503 outcomes, with `private, no-store`, `noindex`, `no-referrer` and `nosniff` headers.
- Unexpected gate results and exceptions are normalised to a non-success response.

## 4. Existing test coverage reviewed

| Area | Existing coverage |
|---|---|
| JWT signature and algorithm | RS256 success; foreign signing key and non-RS256 rejection |
| JWT issuer/audience/time | Wrong issuer/audience, expired token and future `nbf` rejected |
| JWT required claims/config | Missing subject/email/expiry and invalid configuration rejected |
| Header and size | Unsigned email header is not trusted; oversized assertion rejected |
| Local identity mapping | Exact issuer/subject matching; no email matching; malformed/unmapped identity denied |
| Account state and role | Disabled/unexpected status and unknown role denied |
| Permission matrix | All 13 permissions evaluated for Owner, Editor and Reviewer |
| D1 failures | Missing binding and query failures fail closed |
| Client role spoofing | JWT role-like claim does not override local role |
| Response handling | Generic denial, security headers, unexpected result and thrown gate exception |
| Built Worker | Unconfigured GET /admin returns 503; configured GET without assertion returns 401 |

## 5. Demonstrated test gap and correction

The built-Worker smoke test exercised only the GET denial path. It did not verify that unsupported mutation methods or unimplemented nested admin paths remain unavailable at the actual Worker routing boundary.

The audit branch extends `scripts/admin-worker-smoke.js` to check:
- POST, PUT, PATCH and DELETE requests to `/admin` return a non-success 4xx response; and
- GET `/admin/unimplemented-child` returns 404.

These are regression checks, not evidence of a previously exploitable mutation route. No route implementation or application authorisation logic was changed.

## 6. Findings and limitations

- **No blocking defect identified in the inspected application authentication/authorisation code** at the audit baseline. This is a static code-review conclusion, not production assurance.
- The repository contains no additional admin API or nested admin route to audit at this baseline.
- The actual Cloudflare Access application/policy, deployed assertion delivery, live issuer/audience values and account-specific session settings were not verified. This task does not authorise Cloudflare dashboard access/configuration or live identity tests.
- The shared verifier exposes `issuedAt: null` when `iat` is absent and does not enforce a bootstrap-specific maximum age. The existing D-6 maximum-age decision is a separate bootstrap gate; this audit does not change or approve it.
- The existing route is GET-only and has no state-changing operation. CSRF/Origin controls must be assessed when mutation endpoints are proposed.
- The first-Owner bootstrap, Owner recovery, remote D1, secrets, deployment, production activation and paid services remain outside this task.

## 7. Verification status

- Static source and test inventory completed against the baseline SHA above.
- New built-Worker smoke assertions are committed on `security/admin-authorization-test-audit`.
- Full repository validation is delegated to the configured GitHub Actions workflow on the final PR head. No local test execution is claimed in this report.
- Claude's independent review of the exact final PR head remains required before merge.
