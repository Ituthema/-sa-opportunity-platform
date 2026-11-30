# Stage 4B — First-Owner Bootstrap Endpoint Specification

- **Task ID:** `STAGE4B-BOOTSTRAP-ENDPOINT-SPEC`
- **Status:** Proposed technical specification; independent security review and Project Owner acceptance are required before endpoint implementation.
- **Specification owner:** ChatGPT
- **Independent reviewer:** Claude (risk-based mandatory review; reviewer must not implement this specification)
- **Verified source baseline:** `main@2c6e9154cb32da901c17943e9ce1e4a88a87638d` (PR #36 merge)
- **Decision authority:** Project Owner
- **Scope:** Documentation and technical specification only.
- **Not authorised:** application code/routes, SQL/migrations, local or remote D1 writes, Cloudflare Access configuration, secrets/environment changes, deployment, billing or paid services.

## 1. Purpose and decision summary

Specify a temporary, operator-initiated operation for creating the first active local platform Owner. This is a one-time bootstrap exception to the normal Owner-controlled account lifecycle. It is not public registration, automatic first-login provisioning, a reusable administrator-creation API or an account-recovery mechanism.

The Owner-approved direction in ADR-0002 is retained:

1. Cloudflare Access is the outer access gate.
2. The Worker independently verifies the signed `Cf-Access-Jwt-Assertion` on the bootstrap request.
3. The freshly verified issuer and subject must exactly match a temporary operator-configured allowlist.
4. A separate explicit bootstrap-enabled setting must be enabled.
5. The Owner row and successful `admin.bootstrap_completed` audit event must be committed in one D1 `batch()`.
6. The new Owner is the audit actor, explicitly identified as a bootstrap exception—not as an action approved by a pre-existing Owner.
7. After success, disable the bootstrap setting and remove the temporary allowlist immediately; remove the temporary route later through a separate reviewed change after normal Owner authentication and role lookup have been verified.

This specification does not expand Design G. Migration 0004 protects one successful completion marker; it does not independently enforce a sole-Owner database invariant or prove that an existing Owner was the first Owner. The endpoint must therefore enforce the bootstrap preconditions in its own atomic transaction and must fail closed if any Owner already exists.

## 2. Current repository facts and implementation blockers

The following facts were checked against the source baseline:

- `src/lib/auth/cloudflare-access-jwt.js` exports `verifyCloudflareAccessRequest(request, config, options)`. It validates the Access JWT signature, issuer, audience, RS256 algorithm and time claims; it requires non-empty `sub` and `email` claims and returns a minimal identity object.
- The verifier is not connected to an application route. No admin route, local identity mapping or server-side role enforcement currently exists.
- Migration 0002 defines `admin_users`, including unique (`identity_issuer`, `identity_subject`), role/status checks and the `provisioned_by_admin_id` foreign key.
- Migration 0004 rebuilds `admin_audit_events` as `WITHOUT ROWID` and retains the Design G success-marker index and triggers.
- The audit trigger requires the successful completion event's actor and target to be the same existing active Owner, with exact issuer/subject attribution.
- The D1 binding is named `DB` in `wrangler.jsonc`; the configured database ID is a placeholder. This specification authorises no remote database operation.
- The current verifier does **not** enforce the database's 255-character subject limit, issuer's 512-character limit, or all database text checks. It must not pass an over-limit value to D1 and must never truncate or normalise the opaque subject.

### 2.1 Mandatory pre-implementation blockers

1. **Identity claim bounds:** add or otherwise prove server-side checks compatible with migration 0002 before persistence: issuer length at most 512; subject length at most 255; email length at most 254; non-empty values and no NUL characters; and the database's accepted whitespace rules. Preserve the exact subject byte-for-byte. Do not silently trim, lowercase, truncate or otherwise transform issuer/subject. Email may be normalised only as profile metadata, never as an identity key.
2. **Email semantics:** the current verifier checks that `email` is a non-empty signed claim but does not check an `email_verified` claim. Do not describe the email as verified until the Cloudflare Access claim contract for the selected configuration is confirmed. Email is not used for allowlisting or account matching. If the claim is not contractually verified, either treat it as unverified profile metadata or resolve a separately approved approach; do not invent a verification guarantee.
3. **Runtime and route feasibility:** verify the Astro SSR/Cloudflare Worker request path, environment binding access and existing route inventory in a separate implementation task. The repository currently has no admin route; this specification does not reserve a path or claim one exists.
4. **Design G consistency:** reconcile any stale documentation that still describes the superseded Option E guard. ADR-0002 and migration 0004 are the current Design G source of truth. In particular, `docs/STAGE4B_BOOTSTRAP_GUARD_FEASIBILITY.md` must be checked and reconciled before implementation if it still describes a separate singleton guard table.
5. **Operational prerequisites:** actual Cloudflare Access policy capability, exact issuer/audience, Free-plan eligibility, secret/configuration handling and the operator runbook require separate Project Owner approval. Public repository documentation cannot contain real identities or secret values.

If any blocker cannot be resolved within the R0.00 constraint, stop and return to the Project Owner. Do not weaken the identity or transaction requirements to make implementation easier.

## 3. Proposed endpoint contract

The final route path must be selected only after inspecting the Astro route inventory and confirming no collision. This specification intentionally does not claim that a route already exists.

| Element | Requirement |
|---|---|
| Operation | One-time first-Owner bootstrap |
| Method | `POST` only |
| Path | To be selected in the implementation task after route inventory; one exact route, no wildcard or alias |
| Authentication | Fresh server-side Cloudflare Access JWT verification on every request |
| Additional identity gate | Exact configured issuer + subject allowlist match |
| Feature gate | Explicit bootstrap-enabled configuration must equal the approved enabled value |
| Request body | No identity, role, status, issuer, subject or email accepted from the browser; preferably empty JSON object only |
| Response | Minimal generic success/failure result; no token, claim, SQL, database or internal exception details |
| Caching | No-store; no CDN/browser caching of the response |
| CORS | No permissive cross-origin access |
| Methods | All non-POST methods rejected; GET must never perform or preview a state-changing bootstrap |
| Retry | A repeated or concurrent attempt must fail without creating another Owner or changing the successful marker |

The request must not accept a browser-supplied identity, email, role, Owner ID, audit actor, database state or completion flag. Generate the new opaque admin ID and audit event ID server-side using a cryptographically secure source available in the Worker runtime.

A success response may return only a non-sensitive completion indication and an opaque request/correlation identifier. It must not return a JWT, Access assertion, secret, allowlist value or unnecessary admin personal data.

## 4. Request security and authentication sequence

The implementation must apply the checks in this order and fail closed:

1. **Method and request-shape gate:** require POST, the expected content type, bounded body size and the exact endpoint path. Reject unsupported methods with 405 and an appropriate `Allow: POST` header.
2. **Origin / CSRF gate:** require an exact same-origin `Origin` matching the configured canonical application origin; reject missing, malformed or mismatched Origin. Where available, reject `Sec-Fetch-Site` values other than `same-origin`. Do not enable permissive CORS. Require a non-simple request content type and a deliberate custom request header if the chosen browser flow supports it. These checks must be tested against form submissions and cross-origin fetches; they are not replaced by Cloudflare Access.
3. **Feature gate:** require the explicit bootstrap-enabled setting to be exactly enabled. Missing, malformed or any other value means disabled.
4. **Configuration validation:** require the verifier's team domain and audience, the exact temporary allowlist issuer and subject, and canonical origin configuration. Missing or malformed configuration means disabled/denied. Never log configuration values.
5. **Fresh Access JWT verification:** call the existing verifier on the current request. Do not trust `Cf-Access-Authenticated-User-Email`, unsigned identity headers, query parameters, request body fields, browser storage or an earlier client-side verification.
6. **Identity bounds:** enforce the database-compatible issuer/subject/email constraints described in section 2.1 before any D1 statement. Reject, never truncate, over-limit claims.
7. **Exact allowlist match:** compare the verified issuer and subject exactly with the operator-configured pair. Comparison is case-sensitive and byte-for-byte for the subject. Email, email domain and display name are never fallback identity keys.
8. **Database preflight:** read current bootstrap marker and Owner state for a safe, generic decision and operator diagnostics. This preflight is not the concurrency control and must not be relied on as the only guard.
9. **Atomic D1 batch:** execute the conditional Owner insert followed by the completion-event insert in one `DB.batch()`. The SQL conditions and existing Design G triggers must make a stale preflight, a concurrent request or a pre-existing Owner fail atomically.
10. **Postcondition verification:** verify the batch result and query the resulting Owner/marker relationship before returning success. A successful HTTP response must not be sent merely because the batch call returned without a thrown exception; confirm expected affected-row counts and matching persisted IDs.
11. **Shutdown signal:** return the minimal success result only after the durable postcondition is confirmed. The operator must immediately disable the feature and remove the temporary allowlist through the separately approved configuration procedure.

No role is granted merely because JWT verification succeeded. The endpoint is the single narrowly scoped exception that creates the initial active Owner; it does not establish general admin authorisation for other routes.

## 5. Database preconditions, atomicity and concurrency

### 5.1 Preconditions

The bootstrap operation is eligible only when all of the following are true at the time of the transaction:

- No `admin_users` row with `role = 'owner'` exists, regardless of whether that row is active or disabled.
- No successful `admin.bootstrap_completed` event exists.
- The request's exact verified identity matches the temporary allowlist.
- The feature flag is enabled and all request/security checks pass.

If any Owner row exists—even disabled—or the completion marker exists, the endpoint must refuse bootstrap. It must not reactivate, replace, repair, or add another Owner. Recovery and Owner replacement are separate Owner-approved designs.

### 5.2 Required transaction shape

The implementation must use Cloudflare D1's atomic `DB.batch()` API for the complete write. Do not use separate independent `run()` calls and do not rely on a read-then-write sequence alone.

The batch must have this logical order:

1. **Conditional Owner insert.** Insert exactly one new `admin_users` row with a server-generated opaque ID, exact verified issuer and subject, approved email metadata, `role = 'owner'`, `status = 'active'`, and `provisioned_by_admin_id = NULL`. The INSERT must be conditional on both (a) no Owner row existing and (b) no successful bootstrap marker existing. It must not overwrite or update an existing identity.
2. **Completion event insert.** Insert exactly one `admin.bootstrap_completed` audit event with:
   - `actor_admin_id` = the newly generated Owner ID;
   - `actor_issuer` and `actor_subject` = the exact freshly verified identity;
   - `target_type = 'admin_user'`;
   - `target_id` = the same new Owner ID;
   - `outcome = 'success'`;
   - server-generated event ID, timestamp default and bounded request/correlation ID;
   - a minimal change summary identifying the bootstrap exception, without secrets or unnecessary personal data.

The audit insert must be constructed so that it fails if the first statement did not create the exact new Owner row. The existing Design G trigger's requirement that actor and target identify the same active Owner, together with a fresh collision-resistant ID, is a required defence. Do not allow the event insert to attach to a pre-existing Owner.

A D1 batch failure at either statement must roll back both statements. The implementation must verify the actual D1 batch semantics and result metadata in the pinned local Wrangler/D1 test environment before this design is considered proven.

### 5.3 Concurrency and limitation statement

The successful completion marker's partial unique index and trigger are the database-level serialization backstop for concurrent endpoint attempts. If two requests race, at most one successful completion event may commit; the losing batch must roll back its Owner insert. The conditional Owner insert additionally refuses to create an Owner if one already exists when its statement executes.

This is an endpoint transaction guarantee, not a universal sole-Owner database invariant. Design G does not prohibit privileged direct DML from inserting another Owner outside this endpoint, and a privileged schema operator can alter the triggers/index. No implementation or documentation may claim otherwise. The future normal admin provisioning workflow must separately enforce Owner permissions and its own database/application controls.

## 6. State machine and failure behaviour

| State | Meaning | Endpoint behaviour |
|---|---|---|
| Disabled | Feature flag missing/false/malformed or required config missing | Deny; perform no D1 writes |
| Not authenticated | Missing, malformed, expired, wrong issuer/audience or invalid signature | Deny; perform no D1 writes |
| Not allowlisted | JWT valid but issuer/subject pair does not exactly match configured pair | Deny; perform no D1 writes |
| Already owned | Any Owner row exists, active or disabled | Refuse; do not modify Owner or marker |
| Already completed | Successful completion marker exists | Refuse permanently; do not reopen |
| Eligible | All request, identity and DB preconditions pass | Attempt one atomic batch |
| Completed | Owner and completion event both committed and postconditions verified | Return minimal success; trigger immediate operator shutdown |
| Failed | Any statement, constraint, trigger, postcondition or runtime operation fails | No partial Owner/marker; generic failure response; preserve safe internal correlation evidence |

Expected failure classes include missing/invalid configuration, authentication failure, allowlist mismatch, CSRF/origin rejection, any pre-existing Owner, existing completion marker, identity uniqueness conflict, Owner insert failure, audit insert/trigger failure, D1 batch error, concurrent duplicate request, postcondition mismatch and unexpected runtime exception.

Do not return raw SQL errors, constraint names, table names, JWT details or stack traces to the caller. Internal logs must use a correlation ID and a bounded failure category only. Do not log the JWT, Access cookie, raw request headers, allowlist subject, secret values or full identity claims. Do not log email unless an independently approved operational need exists.

A failure must not be reported as success. If the D1 batch reports success but the postcondition cannot be verified, treat the outcome as indeterminate, do not retry automatically, do not return success, and require a controlled local investigation before any further attempt. The permanent marker must be checked before any retry.

## 7. HTTP response and privacy requirements

- Use non-cacheable responses, including `Cache-Control: no-store`.
- Do not include authentication assertions, secrets, issuer/subject allowlist values, database contents or stack traces in responses.
- Use generic response messages for denied/failed bootstrap states so the endpoint does not reveal whether a particular person is allowlisted or whether an Owner identity exists.
- Distinguish only what the operator needs to act safely (for example, disabled/unavailable versus a generic rejected request) and do not disclose internal database details.
- Do not persist JWTs, cookies, raw headers or bootstrap tokens.
- Keep audit `change_summary` minimal and non-sensitive.
- Ensure logs and error reporting redact identity and credential material.
- No browser-side role, Owner status or bootstrap-completed flag is trusted.

## 8. Operator lifecycle and shutdown

The endpoint is not ready for live use until a separate, approved operator runbook exists. That runbook must be private where it contains real identity or configuration data and must cover:

### Before enabling

1. Confirm the Owner has separately approved the actual Cloudflare Access application/policy configuration and that it is available within the R0.00 Free-plan constraint.
2. Confirm exact issuer, audience and expected human subject from the approved Access setup; do not place values in this public repository.
3. Confirm the intended human can authenticate through Access and that the Worker independently verifies the JWT.
4. Confirm the temporary allowlist contains exactly one issuer/subject pair and the feature is disabled by default.
5. Confirm no Owner row and no completion marker exist using an approved, separately authorised environment-specific procedure.
6. Confirm the deployed code version, route protection, origin and CSRF checks, monitoring and rollback procedure.
7. Obtain explicit approval for every required secret/configuration change and any deployment or remote D1 action.

### After success

1. Immediately set the bootstrap-enabled setting to disabled.
2. Remove the temporary issuer/subject allowlist.
3. Confirm those configuration changes are effective; do not assume a local environment edit changes a deployed Worker.
4. Verify normal Owner JWT authentication, exact local identity mapping, active status and server-side role lookup using a separately reviewed implementation.
5. Verify the single successful completion event and its actor/target identity relationship without exporting personal data into public logs.
6. Record operational completion in private records without email, subject, token, secret or Access cookie in public GitHub issues/commits.
7. Remove the temporary route in a separate reviewed change once normal Owner authentication and role lookup are confirmed, as required by ADR-0002 D-4. Do not leave it indefinitely because the feature flag is disabled.

If normal Owner authentication/role lookup is not implemented and verified, do not proceed to a real bootstrap. Do not leave a live temporary endpoint as a substitute for the missing admin authentication layer.

## 9. Required local test plan

All tests must use synthetic identities, disposable local D1 and pinned project tooling. No real identity, live Access token, remote D1, Cloudflare Access configuration or production data is permitted in the implementation test suite.

### Authentication and configuration

- Valid synthetic signed Access JWT with correct issuer, audience, RS256 signature and time claims.
- Missing, malformed, oversized, expired, not-yet-valid, wrong-issuer, wrong-audience and invalid-signature tokens.
- Missing/invalid feature flag, team domain, audience, allowlist issuer, allowlist subject and canonical origin.
- Service-token or non-human identity rejection according to the verifier contract.
- Empty, whitespace-only, NUL-containing and over-limit issuer, subject and email claims.
- Subject comparison is exact and case-sensitive; no trimming, lowercasing or truncation.
- A valid JWT with the wrong allowlist subject is denied and performs zero writes.
- A signed email claim is not treated as proof of email verification unless the configured claim contract explicitly establishes it.

### Request boundary

- GET, HEAD, PUT, PATCH, DELETE and OPTIONS cannot execute bootstrap.
- Missing, malformed, cross-origin or mismatched Origin is denied.
- Cross-site `Sec-Fetch-Site`, form-encoded submissions, unsupported content types, oversized body and unexpected fields are denied.
- No permissive CORS headers; no-store response headers are present.
- Browser-supplied issuer, subject, email, role, status, admin ID or completion state is ignored/rejected.

### Database and lifecycle

- Empty database: exactly one active Owner and exactly one successful marker commit.
- Existing active Owner: request refused; no additional Owner and no marker.
- Existing disabled Owner: request refused; no additional Owner and no marker.
- Existing marker with Owner active: request refused.
- Existing marker with Owner disabled: request refused; never reopen bootstrap.
- Exact issuer/subject uniqueness conflict: full rollback and generic failure.
- Owner insert constraint failure: no Owner and no marker.
- Audit insert/trigger/foreign-key failure after Owner insert: Owner insert rolls back.
- Batch failure and simulated postcondition mismatch: no success response; no partial write.
- Two or more concurrent eligible requests: exactly one batch may commit one Owner and one marker; all losing attempts leave no extra Owner.
- Repeat request after success: no mutation.
- Marker actor ID, target ID, issuer and subject match the new Owner exactly.
- No token, cookie, secret or unnecessary personal data appears in audit rows, logs or responses.
- Verify behaviour with the actual pinned Wrangler version and disposable local D1; record exact versions, command results and test counts.

The tests must prove the actual implementation's SQL statement ordering and batch rollback behaviour. Merely mocking `DB.batch()` is insufficient for the atomicity and trigger claims.

## 10. Acceptance criteria for the specification and later implementation

### Specification acceptance (this task)

- [ ] Claude independently reviews the complete specification and identifies security/design gaps.
- [ ] ADR-0002 Design G boundaries and the limitations of migration 0004 are represented accurately.
- [ ] The current verifier's missing database-compatible claim bounds and email-verification ambiguity are explicit blockers.
- [ ] The conditional Owner insert + audit event transaction and rollback requirements are unambiguous.
- [ ] Route path is not invented before route inventory; all external approval gates remain intact.
- [ ] Task register, assignment ledger and handover accurately identify the next implementation decision.
- [ ] Project Owner accepts or amends the specification before endpoint implementation is assigned.

### Endpoint implementation acceptance (separate task; not authorised here)

- [ ] Exact route contract and route inventory approved.
- [ ] Claim bounds, exact allowlist comparison and fresh JWT verification tested.
- [ ] CSRF/origin/method/body boundaries tested.
- [ ] Conditional Owner insert and completion event execute in one D1 batch.
- [ ] Local D1 proves all-or-nothing rollback on every failure path.
- [ ] Concurrent requests prove one winner and no extra Owner rows through the endpoint.
- [ ] Existing active or disabled Owner blocks bootstrap.
- [ ] Success marker and Owner attribution match exactly.
- [ ] Generic responses, no-store, redaction and privacy requirements pass.
- [ ] Normal Owner authentication and server-side role lookup are independently implemented and verified before live bootstrap.
- [ ] Independent security review and CI pass; Project Owner explicitly approves merge.
- [ ] Any Cloudflare configuration, secrets, remote D1, deployment, billing or paid service has its own separate approval.

## 11. Explicit non-scope and next handover

This specification creates no endpoint, route, handler, SQL, migration, test, environment variable, secret, Cloudflare policy or database record. It does not grant an implementation owner authority to perform live bootstrap.

After Claude's independent review, resolve findings and obtain the Project Owner's acceptance of this specification. Only then create a separate implementation task with exactly one implementation owner, a different independent reviewer, exact base SHA, branch, dependencies and acceptance criteria. The implementation owner may be ChatGPT or Claude according to capability and availability; neither has a permanent exclusive role.

**Hard approval boundary:** no endpoint implementation, local D1 writes/migrations, remote D1 operation, Cloudflare Access configuration, secrets, deployment, billing or paid services are authorised by this specification or by the documentation PR that carries it.
