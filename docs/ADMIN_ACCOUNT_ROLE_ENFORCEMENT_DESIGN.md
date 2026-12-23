# Admin Account Lifecycle and Permission Enforcement — Security Design

- **Task:** `ADMIN-ACCOUNT-AND-ROLE-ENFORCEMENT` ([Issue #76](https://github.com/Ituthema/-sa-opportunity-platform/issues/76))
- **Phase:** Bounded admin route-control implementation authorised; account lifecycle design remains unimplemented.
- **Status:** Default-deny route guard is being implemented under Issue #95. Account lifecycle mutations, provisioning, bootstrap and recovery remain unauthorised.
- **Baseline:** `main@9feee98bfe48de3a6efe2931ea231e73a56f4ad0` (after design-only PR #91 merge, 2026-12-20).
- **Prior design:** PR #91 merged at `9feee98bfe48de3a6efe2931ea231e73a56f4ad0`; Claude's exact-head review findings F-1 to F-5 are addressed in this revision.
- **Implementation owner:** ChatGPT (design phase).
- **Independent reviewer:** Claude (read-only; exact-head review required).
- **Approval:** Project Owner authorised proceeding to the next development step in the project conversation on 2026-12-20. This is treated as authority to prepare this design proposal only, not authority to implement account mutations, bootstrap, recovery, infrastructure or live operations.

- **Subsequent bounded approval (2026-12-22):** after Claude's independent APPROVE of the amended Issue #95 specification, the Project Owner separately authorised ChatGPT to implement only the default-deny route boundary, route+method registry, whole-manifest inventory, static-asset guard, protected response semantics and tests defined in Issue #95. This does **not** authorise any account lifecycle mutation, provisioning, bootstrap/recovery, D1 schema/migration, remote operation, Cloudflare Access configuration, secret/live identity operation, denial-event persistence or deployment. Claude remains the independent read-only reviewer.
- **Implementation task:** [Issue #95](https://github.com/Ituthema/-sa-opportunity-platform/issues/95), branch `security/admin-route-default-deny`, base `85bcebb01482ed7cc179f664047b28bfa8e80400`.
- **First verification gate:** A-1 must prove middleware coverage for matched routes and protected-prefix unmatched 404s using the pinned Astro/Cloudflare adapter build. If coverage is insufficient, stop and return for architecture review; do not invent an alternative dispatcher in this task.
- **Reproducible dependency installation:** tracked separately in [Issue #96](https://github.com/Ituthema/-sa-opportunity-platform/issues/96); outside Issue #95 scope.

## 1. Executive design decision

Retain the existing Cloudflare Access JWT verification and exact local `(identity_issuer, identity_subject)` account mapping as the authentication boundary. Retain the fixed server-side Owner/Editor/Reviewer permission map. Extend protection from the currently implemented `GET /admin` entry route to a **default-deny admin route boundary**, then expose account lifecycle operations only through explicit Owner-authorised server-side commands.

No email, domain, display name, browser role, unsigned Access email header or client-supplied account identifier is an authority source. The verified issuer/subject pair identifies the external identity; the local D1 row supplies active status and role.

This design proposes:
1. a central admin-prefix guard for `/admin`, `/admin/*`, `/api/admin` and `/api/admin/*`;
2. an explicit route-to-permission registry, enforced by a CI route-inventory test so new admin routes cannot silently omit a permission;
3. a small, fixed set of Owner-only account lifecycle operations (provision, activate, disable, role change, controlled identity reassignment);
4. atomic D1 writes for each state change and its audit event;
5. synthetic-identity and disposable local-D1 tests only.

The implementation mechanism for the central guard must be verified against the repository's Astro/Cloudflare adapter and route matching behaviour before coding. A middleware-only solution is not accepted unless tests prove it covers every relevant route and method, including encoded and nested path variants. Static delivery is a separate boundary: prerendered routes and files under `public/` can bypass Worker middleware entirely and must be rejected by build-time policy checks when they occupy protected admin prefixes.

## 2. Verified baseline and existing controls

At baseline `88e188912c1abfc7ceae63cd1a22b8c79a749cb6`:

- The tracked application has one admin route: `src/pages/admin/index.ts`, exporting `GET` only.
- `src/lib/auth/cloudflare-access-jwt.js` verifies the signed Access assertion; `require-admin.js` composes verification with local authorisation.
- `admin-authorization.js` resolves the exact issuer/subject pair using bound SQL parameters, re-checks exact equality, requires `status === "active"`, rejects unknown roles and evaluates a fixed permission map.
- The existing permission map has 13 named permissions:
  - Owner: all 13.
  - Editor: dashboard view, draft create/edit, source management.
  - Reviewer: dashboard view, source management, verification, editorial approve/reject, publish/unpublish, close/archive.
- The local database schema has `admin_users` and `admin_audit_events`. Migrations 0003/0004 provide the Design G success-marker guarantee, not a sole-Owner invariant.
- Existing unit tests cover exact identity mapping, the role/permission matrix, unknown role/permission denial, disabled accounts, database failures and generic admin route responses.
- No admin account mutation endpoint or full editorial route is currently implemented.
- PR #90 identified the route-level opt-in risk: future nested admin routes are not automatically gated unless they explicitly invoke the permission gate.

This baseline is a repository-source finding. External Cloudflare Access application/policy state and production assertion delivery remain unverified under Issue #69.

## 3. Route boundary and default-deny policy

### 3.1 Protected path classes

| Path class | Default | Required decision |
|---|---|---|
| `/admin` and `/admin/*` | Deny unless a registered route handler authorises | Signed Access assertion, active local account, named permission |
| `/api/admin` and `/api/admin/*` | Deny unless a registered API handler authorises | Same gate plus operation-specific permission and mutation protections |
| Public pages and public opportunity reads | Public | Never inherit admin authentication requirements |
| Other `/api/*` | Explicit endpoint policy | No implicit access to admin data |

Path matching must be based on the URL pathname after the platform's documented URL parsing, with explicit tests for:
- exact prefix root and nested paths;
- trailing slash and repeated slash;
- percent-encoded separators and dot segments;
- case behaviour (do not silently lowercase paths unless the router itself does);
- query strings (must not affect route protection);
- every HTTP method, including unsupported methods and `OPTIONS`;
- framework-generated paths that may share prefixes;
- prerendered Astro routes under either protected prefix (prohibited);
- emitted build artifacts and `public/` files whose output path falls under either protected prefix (prohibited by default).

### 3.2 Enforcement design

Use two complementary controls:

1. **Runtime default-deny boundary.** A central Astro middleware or equivalent Worker request dispatcher intercepts all admin-prefix requests before route handling. It must require a route registration declaring the exact permission and must deny unregistered admin paths. The existing route handler's permission gate can remain as defence in depth during transition, but avoid duplicate database lookups once the final interface is settled.
2. **Build-time route and static-output inventory.** CI enumerates the actual Astro route manifest and compares every admin-prefix route and method with an explicit registry. It fails closed if the manifest cannot be read or parsed, if a protected route is configured for prerendering, or if any built output/public asset is emitted beneath `/admin` or `/api/admin`. A new route with no policy, a duplicate/conflicting policy, or a policy referring to an unknown permission also fails CI. The test must inspect final build output, not only source filenames.

The implementation must not rely on a manually maintained list alone if the actual Astro route manifest can be inspected. The test must fail closed when the manifest cannot be read or parsed. If the adapter's middleware lifecycle cannot reliably cover every route, use a generated route wrapper/dispatcher pattern and prove it with built-Worker smoke tests.

The guard must not block public routes. Unregistered admin paths may return 404 to avoid revealing route existence; registered routes return a generic 401/403/503 response according to the established safe response policy. Unsupported methods must not fall through to an unguarded handler.

### 3.3 Permission registry

The initial registry must be a code-owned immutable mapping from route + method to one existing permission string. No permission names are supplied by request data. The route handler must still authorise the exact action at the service boundary for sensitive mutations; route gating alone is insufficient.

Do not invent additional permissions silently. If the current 13-permission matrix cannot express a new operation, document the proposed permission and obtain approval before changing the matrix.

## 4. Account lifecycle

All lifecycle operations are Owner-only and require fresh Access JWT verification, exact local account resolution and `admin.accounts.manage`. They must be server-side actions; hiding controls in a UI is not authorisation.

| Operation | Proposed behaviour | Required safeguards |
|---|---|---|
| Provision account | Create a new local row in disabled state | Owner obtains canonical issuer and immutable subject from trusted Cloudflare Access/IdP administrative audit or identity-console evidence after the person has authenticated to Access but before application access; independently confirms the person's identity out of band; uniqueness enforced; never accepts a user-supplied JWT/claim as proof; never auto-provisions on login. If exact trusted evidence is unavailable, defer provisioning. |
| Activate | Change disabled to active | Confirm exact mapped identity and role; audit in same transaction |
| Disable | Change active to disabled | Immediate effect on next protected request; preserve row and history |
| Change role | Replace one valid fixed role with another | Explicit before/after role; no self-escalation; audit atomically |
| Update email metadata | Update display/contact metadata only | Must not alter identity mapping; do not claim provider email is verified without provider-contract evidence |
| Reassign issuer/subject | High-risk exceptional operation | Separate Owner confirmation, fresh verification of old and new identity, independent out-of-band verification, uniqueness check, atomic audit, preserve status/role unless separately authorised |

No public registration, invitation links, email-based matching, automatic first-login provisioning, custom roles, self-service privilege changes, hard deletion or app-managed sessions are proposed.

### 4.1 Self-modification and separation of duties

- An Owner must not change their own role or disable their own account through the ordinary account-management operation.
- Self-service email metadata updates may be allowed only if the verified issuer/subject remains unchanged and the operation is audited; otherwise defer.
- Identity reassignment is not a routine account update and must not be combined with a role or status change.
- A last-active-Owner safeguard is required for disable/role-change operations: deny an operation that would leave no active Owner. Application validation is defence in depth; the authoritative invariant must be enforced by a database trigger in the same write transaction so concurrent requests cannot each demote a different Owner. The current Design G marker does not enforce this invariant.
- A database trigger must also prevent deleting the last active Owner, even though hard deletion is not exposed by the application.
- The database's successful bootstrap marker does not prove that the current active Owner set has size one, or even that an active Owner remains. Do not conflate the marker with active-owner continuity.

The Owner-approved editorial separation-of-duties rule remains distinct from account lifecycle: an account must not approve its own draft where the workflow requires separation. The single-Owner exception remains unresolved and is not decided here.

## 5. Transaction and audit requirements

For each successful state-changing operation:
1. authenticate and resolve the actor from the verified Access assertion and current D1 row;
2. authorise `admin.accounts.manage`;
3. validate the target and requested transition server-side;
4. execute the state transition and its audit write as one D1 `batch()`; never split them into independent requests;
5. verify both statement results and the postcondition before reporting success; a zero-row transition is a conflict/no-op and must not produce a success audit event;
6. return a generic safe result.

**D1 transaction constraint:** Cloudflare documents that Worker-binding `D1Database.batch([...])` executes statements in order in one SQLite transaction and rolls back the batch if a statement fails. D1 does not expose interactive `BEGIN`/`COMMIT` transactions through the Worker binding. Use the documented batch API, not manual transaction control. See the current [D1 SQL statements documentation](https://developers.cloudflare.com/d1/sql-api/sql-statements/) and [D1 Database API](https://developers.cloudflare.com/d1/worker-api/d1-database/).

**F-1 — prevent false-success audit rows:** an unconditional audit `INSERT` following a guarded `UPDATE` is unsafe because a zero-row UPDATE is not itself a SQL error and does not automatically abort a batch. The implementation must make the audit write conditional on exactly the same target identity and transition preconditions as the update, inside the same ordered atomic batch, and prove that both statements affect exactly the expected row count. A viable pattern to validate in disposable local D1 is a conditional audit `INSERT ... SELECT ... WHERE EXISTS (...)` using the identical precondition predicate, followed by the matching guarded UPDATE; the batch transaction prevents another request interleaving between those statements, and any aborting constraint/trigger failure rolls back both. Do not use `RAISE(IGNORE)` or other non-error trigger behaviour for invariant enforcement. If predicate parity and rollback cannot be demonstrated, do not ship the operation: redesign around a database trigger/single-statement mechanism that can bind actor context safely. Add tests for zero-row transitions, mismatched predicates, audit constraint failure and trigger aborts.

**F-4 — database-enforced invariants:** prefer schema-level triggers, validated against D1's supported SQLite behaviour, to protect invariants that must survive concurrent requests and application defects. Proposed triggers must (a) abort every UPDATE or DELETE of `admin_audit_events`; and (b) abort an `admin_users` UPDATE or DELETE that would remove the final active Owner. The trigger condition must evaluate the post-change active-Owner count within the same SQLite write transaction. Use `RAISE(ABORT, ...)`, not `RAISE(IGNORE)`. Keep application checks for clear user-facing errors, but treat the database guard as authoritative. The design does not authorise a migration; trigger syntax, existing migration conventions and D1 compatibility must be tested locally before implementation approval.

Never infer success solely from the fact that `batch()` resolved: inspect each returned D1 result's `changes`/returned rows and enforce expected counts. If a transition affects zero rows, return a generic conflict and do not claim it succeeded. An audit insert failure or trigger abort must cause the batch to roll back the account change.

Minimum event catalogue (final names and fields require review):
- `admin.provisioned`
- `admin.activated`
- `admin.disabled`
- `admin.role_changed`
- `admin.email_metadata_changed`
- `admin.identity_reassigned`
- `admin.authorization.denied` (only for a verified, locally mapped actor denied by the permission decision; never for missing/invalid/expired assertions or unknown/unmapped identities; admitted only after a non-D1 rate limiter allows the event, with a fixed per-actor/event-window ceiling; coordinate retention with Issue #72. If no non-D1 rate bound is available, do not persist this event to D1.)

Audit records identify the verified actor and target, timestamp, request correlation ID where available, safe outcome and an allowlisted redacted change summary. Never include JWTs, cookies, raw headers, secrets, full evidence or unnecessary personal data. Do not claim cryptographic immutability: the audit table is application-append-only and privileged schema operators remain outside its guarantee.

No ordinary operation may update/delete audit rows or hard-delete admin accounts.

## 6. Failure and response policy

- Missing, malformed, expired or unverifiable Access assertion: deny before D1 access and do not write a D1 denial-audit event.
- Missing local account, disabled account, issuer/subject mismatch or unknown role: deny without a D1 denial-audit event because the actor is not a verified, mapped active account.
- Insufficient permission for a verified, mapped actor: deny; a D1 denial-audit event is optional only after a non-D1 rate limiter admits it and the per-actor/event-window ceiling is not exceeded. No unauthenticated or unmapped request may cause a D1 audit write.
- Denial-event retention and deletion/aggregation policy must be aligned with Issue #72 before enabling persistence.
- Missing D1 binding or database failure: fail closed with a generic service-unavailable response.
- Invalid transition, duplicate identity pair, malformed input or conflicting state: reject without partial writes.
- Never reveal whether a particular external identity has a local account to an unauthenticated caller.
- Do not log tokens, claims, database exception details or sensitive input. Use fixed safe markers and bounded request identifiers.
- Admin responses must be non-cacheable and noindex, with the existing security headers retained.
- Mutation endpoints require same-origin/CSRF protection, strict method allowlists, bounded request bodies, content-type validation and safe error handling.

## 7. Required tests

### Route protection
- Every actual admin route and method is registered with a known permission.
- An unregistered nested admin path is denied, not allowed through to a handler.
- Encoded, trailing-slash, repeated-slash and dot-segment cases cannot bypass the guard.
- Unsupported methods cannot reach mutation handlers.
- Public routes remain accessible without Access.
- Built-Worker smoke tests exercise the real generated Worker, not only unit mocks.
- CI fails if any protected admin route is prerendered.
- CI inspects built output and fails if a static asset is emitted beneath `/admin` or `/api/admin`; include requests against the built Worker/output proving such paths cannot be served as unguarded static content.
- Route inventory CI fails on a newly added unregistered admin route or unknown permission.

### Identity and permission
- Existing exact issuer/subject tests remain.
- Full Owner/Editor/Reviewer matrix remains exhaustive.
- No email/domain/display-name matching or client-supplied role grants authority.
- Disabled, unknown, malformed, missing and database-error cases deny.

### Account lifecycle and integrity
- Provision creates disabled only; duplicate issuer/subject is rejected.
- Activation, disable and role change require Owner and audit atomically.
- Editor/Reviewer direct API calls are denied.
- Self-disable/self-demotion is denied under the proposed rule.
- Last-active-Owner invariant is preserved under concurrent attempts.
- Audit failure rolls back the corresponding account change.
- Identity reassignment requires the exceptional control path and cannot be performed by changing email.
- Audit records cannot be changed/deleted through ordinary application paths.
- Tests use synthetic identities and disposable local D1 only.

## 8. Dependencies and explicit exclusions

| Dependency | Relationship |
|---|---|
| Issue #25 — bootstrap DB guard | Design G is only a one-success-marker invariant; preserve its unresolved acceptance and rowid correction status |
| Issue #26 — first-Owner endpoint | Remains blocked; this design does not authorise bootstrap implementation or execution |
| Issue #27 — bootstrap shutdown | Future lifecycle task; unchanged |
| Issue #32 — rowid correction | Remains separately tracked; do not duplicate or silently claim resolved |
| Issue #63 — Owner recovery design | Recovery is separate; no recovery or identity-rebinding shortcut is authorised here |
| Issue #69 — Cloudflare Access protection | External Access configuration and live assertion delivery remain unverified |
| Issue #75 — editorial workflow | Coordinate permission-to-action mapping; do not implement editorial mutations in this task |

Explicitly excluded: bootstrap endpoint or first-Owner creation; Owner recovery/rebinding execution; remote D1 reads/writes/migrations; Cloudflare Access changes; secrets; live identity/provider tests; staging/production deployment; billing/paid services; production data operations.

## 9. Decisions requiring independent review and Owner acceptance

The following are proposals, not silently adopted project decisions:
1. Runtime default-deny middleware/dispatcher plus CI route-inventory enforcement.
2. Last-active-Owner protection and whether any emergency exception exists (default: no exception in the application).
3. Exact account-provisioning input contract: Owner obtains issuer/subject from trusted Access/IdP administrative records after the invitee has authenticated to Access but before application access, then confirms the person's identity out of band. If the trusted source cannot provide an exact immutable subject, provisioning is deferred. Never accept a raw JWT, email address or self-asserted subject as proof.
4. Whether self-service email metadata changes are allowed.
5. Exact identity-reassignment process, if any; default: no in-app reassignment until separately designed and approved.
6. Audit event names, redaction schema and retention policy consistency with Issue #72.
7. D1 `batch()` semantics, conditional audit-write predicate parity, supported trigger behaviour and local concurrency proof for last-Owner preservation. The default design requires DB-level triggers for audit-row immutability and last-active-Owner continuity; implementation must demonstrate D1 compatibility before migration approval.
8. Whether the current 13-permission matrix needs any additions for the actual routes planned under Issue #75.
9. Whether the chosen non-D1 rate-limiting control and Issue #72 retention policy are sufficient before denial-event persistence is enabled.

## 10. Claude review finding disposition (PR #91)

- **F-1:** Addressed by requiring identical conditional predicates for audit and state writes in one ordered D1 batch, exact affected-row checks and rollback tests. The concrete SQL pattern remains a local-D1 implementation proof obligation; it is not asserted as already tested.
- **F-2:** Addressed by prohibiting prerendered protected routes, inspecting built static output and testing the built Worker/output boundary in CI.
- **F-3:** Addressed by excluding unauthenticated, invalid and unmapped requests from D1 denial auditing; persistence is conditional on non-D1 rate limiting and a per-actor ceiling, with Issue #72 retention alignment.
- **F-4:** Addressed by making database triggers the proposed authoritative control for audit-row immutability and last-active-Owner preservation, with application checks only as defence in depth.
- **F-5:** Addressed with a trusted-source provisioning procedure and a defer-if-unverifiable rule. It requires confirming the actual Cloudflare Access/IdP administrative evidence available to the Owner; no provider configuration or live identity operation is authorised by this design.

The D1 statements above were checked against Cloudflare's current documentation on 2026-12-20. The repository has not yet run the proposed trigger/predicate/concurrency tests; those remain implementation acceptance criteria.

No implementation begins from this design document alone. After Claude's exact-head review, the Project Owner must explicitly accept the design and separately authorise a bounded implementation phase.
