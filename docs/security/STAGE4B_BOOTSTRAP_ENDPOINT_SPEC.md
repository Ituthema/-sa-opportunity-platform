# Stage 4B — First-Owner Bootstrap Endpoint Specification

- **Task ID:** `STAGE4B-BOOTSTRAP-ENDPOINT-SPEC`
- **Status:** S-1 to S-4 documentation corrections merged in PR #41; D-6 and D-7 decisions recorded 2026-12-01; Project Owner acceptance has not been granted.
- **Specification owner:** ChatGPT
- **Independent reviewer:** Claude (risk-based mandatory review; reviewer must not implement this specification)
- **Verified source baseline:** `main@4dce52169533a1e6876a46ddab0c464b11903a25` (PR #37 merge)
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

This specification does not expand Design G. Migration 0004 protects one successful completion marker; it does not independently enforce a sole-Owner database invariant or prove that an existing Owner was the first Owner. The endpoint must therefore enforce the bootstrap preconditions in its own atomic transaction and must fail closed if any admin account already exists.

## 2. Current repository facts and implementation blockers

The following facts were checked against the source baseline:

- `src/lib/auth/cloudflare-access-jwt.js` exports `verifyCloudflareAccessRequest(request, config, options)`. It validates the Access JWT signature, issuer, audience, RS256 algorithm and time claims; it requires non-empty `sub` and `email` claims and returns a minimal identity object.
- The verifier is now called by `src/lib/auth/require-admin.js`, which maps the verified issuer and subject to an active local administrator and checks a named permission through D1. PR #50 added the protected, read-only `GET /admin` entry route in `src/pages/admin/index.ts`, using `src/lib/auth/admin-route.js` and the `admin.dashboard.view` permission. This is a separate dashboard-entry route; it is not the first-Owner bootstrap endpoint specified here. The `/admin` route has not been deployed or activated, and no real Cloudflare Access application/policy or production assertion delivery has been verified.
- Migration 0002 defines `admin_users`, including unique (`identity_issuer`, `identity_subject`), role/status checks and the `provisioned_by_admin_id` foreign key.
- Migration 0004 rebuilds `admin_audit_events` as `WITHOUT ROWID` and retains the Design G success-marker index and triggers.
- The audit trigger requires the successful completion event's actor and target to be the same existing active Owner, with exact issuer/subject attribution.
- The D1 binding is named `DB` in `wrangler.jsonc`; the configured database ID is a placeholder. This specification authorises no remote database operation.
- The current verifier does **not** enforce all database-compatible claim constraints. It checks `payload.email.length` in UTF-16 code units, calls `.trim()` on the email and normalises it to lowercase; it preserves `payload.sub` without validating well-formed Unicode, NUL, code-point length or the database's ASCII-whitespace-only non-empty rule. `normaliseTeamDomain()` returns the canonical issuer as `URL.origin`. These behaviours must be handled explicitly before persistence.

### 2.1 Mandatory pre-implementation blockers

1. **Identity claim bounds and Unicode fidelity:** validate the exact values that will be bound to D1 before any statement. SQLite `length(TEXT)` counts Unicode code points, whereas JavaScript string `.length` counts UTF-16 code units. For each persisted text claim, reject ill-formed UTF-16 (including lone surrogates), reject NUL, and count Unicode code points (for example, after a well-formedness check, with `Array.from(value).length`) against the migration limits: issuer 512, subject 255 and email 254. The non-empty check must match migration 0002 exactly: at least one character must remain after excluding only ASCII TAB, LF, VT, FF, CR and SPACE; do not use JavaScript `.trim()` as a substitute for that database rule. Do not Unicode-normalise, trim, lowercase or truncate issuer/subject. Preserve the subject's exact Unicode scalar sequence through D1 binding and read it back for strict string equality with the verified claim. Include astral characters at and around the 255-code-point boundary, malformed surrogate, NUL and ASCII-whitespace-only tests. Email is profile metadata, not an identity key; any existing trim/lowercase policy applies only to the stored metadata value, which must itself pass the database-compatible checks. Do not describe the email as verified.
2. **Email semantics:** the current verifier checks that `email` is a non-empty signed claim but does not check an `email_verified` claim. Do not describe the email as verified until the Cloudflare Access claim contract for the selected configuration is confirmed. Email is not used for allowlisting or account matching. If the claim is not contractually verified, either treat it as unverified profile metadata or resolve a separately approved approach; do not invent a verification guarantee.
3. **Bootstrap route feasibility:** PR #50 has already established the Astro SSR/Cloudflare Worker request path and environment binding access for the separate read-only `GET /admin` route. The first-Owner bootstrap endpoint specified here does not exist. Its exact path must still be selected in a separate implementation task after rechecking the route inventory, and must not collide with or reuse `/admin`. The existence of `/admin` does not establish that bootstrap prerequisites, normal Owner provisioning or live Access configuration are complete.
4. **Design G consistency:** ADR-0002 and migrations 0003/0004 are the current Design G source of truth. The historical feasibility report and roadmap are reconciled in the current post-merge follow-up: Option E is retained only as historical evidence and is not the selected architecture.
5. **Operational prerequisites:** actual Cloudflare Access policy capability, exact issuer/audience, Free-plan eligibility, secret/configuration handling and the operator runbook require separate Project Owner approval. Public repository documentation cannot contain real identities or secret values.

If any blocker cannot be resolved within the R0.00 constraint, stop and return to the Project Owner. Do not weaken the identity or transaction requirements to make implementation easier.


### 2.2 Additional decisions and mandatory operational gates from post-merge review

- **Token age (D-6 decision recorded 2026-12-01):** the Project Owner selected Option A. The request must require a numeric `iat`, reject an `iat` more than five seconds in the future (matching `clockTolerance: 5`), and enforce a bootstrap-specific maximum token age. The maximum-age value remains unset; it must be compatible with the actual Access session and re-authentication policy, verified and approved by the Project Owner before implementation acceptance. The current verifier still accepts a token without `iat` and does not enforce a maximum age; this is an implementation gap. An `iat`-based age limit measures time since application-token issuance, not time since identity-provider login: Cloudflare can automatically renew an expired application token while the global session remains valid and policy still passes, without IdP re-authentication. Cloudflare documents 24-hour defaults for application and global session durations; actual account/application/policy settings must be checked rather than inferred from defaults. See [Cloudflare Access session management](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/). The implementation task must define and test the exact maximum-age boundary: reject when `now - iat` is greater than the approved maximum, accept the exact boundary, and do not apply `clockTolerance` to extend the maximum-age limit. The five-second allowance applies only to the future-`iat` check.
- **Test-only key injection:** `verifyCloudflareAccessRequest` exposes `options.keySet` for deterministic local tests. Production route code must call the verifier without an options argument and must never forward a request, environment or other production-controlled value into `options.keySet`. Tests must prove the production route cannot select injected keys.
- **Static Assets staging proof:** local injected-JWKS tests do not prove that a deployed Static Assets Worker receives `Cf-Access-Jwt-Assertion` or can retrieve Cloudflare JWKS. Before live bootstrap, complete the staging verification already required by ADR-0001, including valid/invalid JWTs, issuer/audience, expiry, key rotation and direct-origin bypass. This requires separate Project Owner approval for Access configuration and staging deployment.
- **Owner recovery:** before any live bootstrap, a separately approved and independently reviewed Owner-recovery design and private operator runbook must exist. It must define an audited recovery path without re-opening, reusing or weakening the first-Owner bootstrap mechanism. This is a live-use prerequisite, not a prerequisite for local implementation or tests.
- **Workers Free CPU:** the current Workers Free plan limit is 10 ms CPU per HTTP request. Measure the actual handler in the Workers runtime and maintain a safe margin below that limit. Network wait for JWKS/D1 is not CPU time, but JWT parsing/verification and Worker-side processing consume CPU. If the handler cannot meet the Free limit, optimise or stop; do not assume a paid upgrade.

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

1. **Feature/configuration gate:** before method, origin/CSRF, authentication or database checks, require the explicit bootstrap-enabled setting to equal the approved enabled value and confirm that all required configuration is present and well-formed: verifier team domain and audience, exact temporary allowlist issuer and subject, and canonical application origin. A disabled flag or missing/malformed required configuration is treated as disabled: return 404 without D1 reads or writes and without an `Allow` header, so the route does not disclose its supported method or state.
2. **Method and request-shape gate:** only after the feature gate passes, require POST, the expected content type, bounded body size and the exact endpoint path. Reject unsupported methods with 405 and an appropriate `Allow: POST` header.
3. **Origin / CSRF gate:** require an exact same-origin `Origin` matching the configured canonical application origin; reject missing, malformed or mismatched Origin. Where available, reject `Sec-Fetch-Site` values other than `same-origin`. Do not enable permissive CORS. Require a non-simple request content type and a deliberate custom request header if the chosen browser flow supports it. These checks must be tested against form submissions and cross-origin fetches; they are not replaced by Cloudflare Access.
4. **Configuration consistency validation:** after the request-boundary checks, validate canonical forms and cross-field consistency of the configuration already confirmed present by the feature/configuration gate. If this second-stage validation detects a malformed or inconsistent value, fail closed with a generic 404 and no D1 access. Missing configuration must never be deferred to this step; it is handled by step 1 before method/origin checks. Never log configuration values.
5. **Fresh Access JWT verification:** call the existing verifier on the current request. Do not trust `Cf-Access-Authenticated-User-Email`, unsigned identity headers, query parameters, request body fields, browser storage or an earlier client-side verification. The shared verifier is responsible for signature and standard JWT verification; it does not currently enforce the bootstrap-specific `iat` policy.
   - **Bootstrap-specific `iat` validation:** immediately after the verifier returns successfully, and before identity-bounds or allowlist checks, the bootstrap request handler must require the verified claims to contain a numeric `iat`, reject values more than five seconds in the future, and reject tokens older than the separately approved bootstrap maximum age. Perform these checks on the verifier's returned, cryptographically verified claims—not on unverified decoded token data. Keep this policy in the bootstrap-specific handler rather than silently treating it as an existing shared-verifier guarantee. The maximum-age value remains unset and must be separately selected and approved before implementation acceptance; until then, the endpoint remains unimplementable and blocked.
6. **Identity bounds:** enforce the database-compatible issuer/subject/email constraints described in section 2.1 before any D1 statement. Reject, never truncate, over-limit claims.
7. **Exact allowlist match:** compare the canonical issuer and subject exactly with the operator-configured pair. The current verifier derives issuer as `new URL(config.teamDomain).origin` after validating HTTPS, the `*.cloudflareaccess.com` host, no port and root path; therefore the allowlist issuer must use that exact canonical origin (lowercase hostname, no trailing slash), and `jwtVerify` already enforces the token's `iss` against it. Retain the issuer+subject pair required by ADR-0002; the subject is the per-human binding and must match exactly, case-sensitively, without Unicode normalisation. Email, email domain and display name are never fallback identity keys.
8. **Database preflight:** read current bootstrap marker and the entire `admin_users` table's existence state for a safe, generic decision and operator diagnostics. This preflight is not the concurrency control and must not be relied on as the only guard.
9. **Atomic D1 batch:** execute the conditional Owner insert followed by the completion-event insert in one `DB.batch()`. The SQL conditions and existing Design G triggers must make a stale preflight, a concurrent request or a pre-existing Owner fail atomically.
10. **Postcondition verification:** verify the batch result and query the resulting Owner/marker relationship before returning success. A successful HTTP response must not be sent merely because the batch call returned without a thrown exception; confirm expected affected-row counts and matching persisted IDs.
11. **Shutdown signal:** return the minimal success result only after the durable postcondition is confirmed. The operator must immediately disable the feature and remove the temporary allowlist through the separately approved configuration procedure.

No role is granted merely because JWT verification succeeded. The endpoint is the single narrowly scoped exception that creates the initial active Owner; it does not establish general admin authorisation for other routes.

## 5. Database preconditions, atomicity and concurrency

### 5.1 Preconditions

The bootstrap operation is eligible only when all of the following are true at the time of the transaction:

- No row of any role or status exists in `admin_users`. An existing Editor, Reviewer, active Owner or disabled Owner all cause bootstrap refusal.
- No successful `admin.bootstrap_completed` event exists.
- The request's exact verified canonical issuer and subject match the temporary allowlist.
- The feature flag is enabled and all request/security checks pass.

If any `admin_users` row exists—regardless of role or status—or the completion marker exists, the endpoint must refuse bootstrap. It must not reactivate, replace, repair, or add another account. This is a conservative empty-admin-table precondition, not a claim that Design G enforces a sole-Owner invariant. Recovery and account replacement are separate Owner-approved designs.

### 5.2 Required transaction shape

The implementation must use Cloudflare D1's atomic `DB.batch()` API for the complete write. Do not use separate independent `run()` calls and do not rely on a read-then-write sequence alone.

The batch must have this logical order and include read-back statements at its end. The implementation must assert each statement's own result; a successful batch call alone is insufficient:

1. **Conditional Owner insert.** Use a plain `INSERT ... SELECT ... WHERE NOT EXISTS` that inserts exactly one new `admin_users` row with a server-generated opaque ID, exact verified canonical issuer and subject, approved email metadata, `role = 'owner'`, `status = 'active'`, and `provisioned_by_admin_id = NULL`. Its conditions must require (a) no row of any role/status in `admin_users` and (b) no successful bootstrap marker. Do not use `OR REPLACE`, `OR IGNORE`, `ON CONFLICT`, UPSERT, or any conflict clause that can suppress, replace or mutate an existing row. A zero-row insert is a failed bootstrap attempt, not success.
2. **Completion event insert.** Insert exactly one `admin.bootstrap_completed` audit event with:
   - `actor_admin_id` = the newly generated Owner ID;
   - `actor_issuer` and `actor_subject` = the exact freshly verified identity;
   - `target_type = 'admin_user'`;
   - `target_id` = the same new Owner ID;
   - `outcome = 'success'`;
   - server-generated event ID, timestamp default and bounded request/correlation ID;
   - a minimal change summary identifying the bootstrap exception, without secrets or unnecessary personal data.

The audit insert must be constructed so that it fails if the first statement did not create the exact new Owner row. The existing Design G trigger's requirement that actor and target identify the same active Owner, together with a fresh collision-resistant ID, is a required defence. Do not allow the event insert to attach to a pre-existing Owner.

3. **In-batch postcondition reads.** Add trailing `SELECT` statements in the same `DB.batch()` to read the newly inserted Owner and successful marker by the generated IDs and exact issuer/subject. Assert the Owner INSERT and audit INSERT each report exactly one changed row using their per-statement D1 result metadata; assert the trailing SELECT results contain exactly the expected Owner and marker relationship, including the unchanged subject. If the selected D1 API/runtime cannot provide reliable per-statement results and trailing reads in one atomic batch, stop and revise the design rather than silently dropping these checks.

A D1 batch failure at either write must roll back both writes. The implementation must verify the actual D1 batch semantics and result metadata in pinned local Wrangler/D1 before this design is considered proven.

### 5.3 Concurrency and limitation statement

The successful completion marker's partial unique index and trigger are the database-level serialization backstop for concurrent endpoint attempts. If two requests race, at most one successful completion event may commit; the losing batch must roll back its Owner insert. The conditional Owner insert additionally refuses to create an account if any `admin_users` row already exists when its statement executes.

This is an endpoint transaction guarantee, not a universal sole-Owner database invariant. Design G does not prohibit privileged direct DML from inserting another Owner outside this endpoint, and a privileged schema operator can alter the triggers/index. No implementation or documentation may claim otherwise. The future normal admin provisioning workflow must separately enforce Owner permissions and its own database/application controls.

## 6. State machine and failure behaviour

| State | Meaning | Endpoint behaviour |
|---|---|---|
| Disabled | Feature flag missing/false/malformed or required config missing | Return 404; perform no D1 reads or writes |
| Not authenticated | Missing, malformed, expired, wrong issuer/audience or invalid signature | Deny; perform no D1 writes |
| Not allowlisted | JWT valid but issuer/subject pair does not exactly match configured pair | Deny; perform no D1 writes |
| Already provisioned | Any `admin_users` row exists, regardless of role/status | Refuse; do not modify any account or marker |
| Already completed | Successful completion marker exists | Refuse permanently; do not reopen |
| Eligible | All request, identity and DB preconditions pass | Attempt one atomic batch |
| Completed | Owner and completion event both committed and postconditions verified | Return minimal success; trigger immediate operator shutdown |
| Failed | Any statement, constraint, trigger, postcondition or runtime operation fails | No partial Owner/marker; generic failure response; preserve safe internal correlation evidence |

Expected failure classes include missing/invalid configuration, authentication failure, allowlist mismatch, CSRF/origin rejection, any pre-existing Owner, existing completion marker, identity uniqueness conflict, Owner insert failure, audit insert/trigger failure, D1 batch error, concurrent duplicate request, postcondition mismatch and unexpected runtime exception.

Do not return raw SQL errors, constraint names, table names, JWT details or stack traces to the caller. Internal logs must use a correlation ID and a bounded failure category only. Do not log the JWT, Access cookie, raw request headers, allowlist subject, secret values or full identity claims. Do not log email unless an independently approved operational need exists.

A failure must not be reported as success. If `DB.batch()` throws (including timeout, transport loss or a runtime error) after the database may have committed, the handler must not assume rollback. Reconcile using the generated Owner/event IDs and exact issuer/subject. Apply these outcomes in order. (a) If the first read finds both the matching active Owner and the matching successful marker, treat the operation as completed, do not retry, and trigger shutdown. (b) If the first read fails, finds only one row, or is otherwise ambiguous, return a generic indeterminate result, stop further attempts and require controlled investigation. (c) A single read that finds neither row is not proof that the batch rolled back: wait for a deliberate delay and perform a second read. If the second read finds both matching rows, apply (a). If it also finds neither, return the generic indeterminate result, do not retry in the request handler, and require operator review after the response. In every other case, apply (b). No automatic retry is permitted. Any later retry may be considered only as a separately authorised operator action after review and independent confirmation that neither write committed and no partial or indeterminate state exists. The delay duration is an implementation parameter: set it explicitly and test it under the pinned local D1/Wrangler failure-reconciliation tests before endpoint implementation acceptance; this specification does not invent a duration. Never create a second Owner to resolve an ambiguous outcome. The same reconciliation rule applies when the batch returns but an in-batch postcondition is missing or mismatched.

## 7. HTTP response and privacy requirements

- Use non-cacheable responses, including `Cache-Control: no-store`.
- Do not include authentication assertions, secrets, issuer/subject allowlist values, database contents or stack traces in responses.
- Use generic response messages for denied/failed bootstrap states so the endpoint does not reveal whether a particular person is allowlisted or whether an Owner identity exists.
- When the bootstrap feature is disabled, return 404 and perform no D1 reads or writes. For all denied attempts (method/origin/CSRF/authentication/allowlist/configuration/precondition failures), write no D1 audit rows; use safe non-D1 operational logging/metrics only where approved. D1 audit writes are reserved for the successful bootstrap completion event.
- Distinguish only what the operator needs to act safely and do not disclose internal database details.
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
5. Confirm `admin_users` is completely empty (no Owner, Editor or Reviewer row of any status) and no completion marker exists using an approved, separately authorised environment-specific procedure.
6. Confirm an Owner-recovery design has been separately approved, independently reviewed and documented. It must be audited and must not reopen or reuse first-Owner bootstrap. This is a prerequisite for live bootstrap, not a prerequisite for local implementation.
7. Confirm the deployed code version, route protection, origin and CSRF checks, monitoring and rollback procedure.
8. Confirm the approved staging test has proved real `Cf-Access-Jwt-Assertion` header delivery to the Static Assets Worker, JWKS retrieval, valid/invalid token handling, issuer/audience, expiry and key rotation, plus direct-origin bypass behaviour. ADR-0001 requires this test and it needs separate Owner approval for Access configuration and staging deployment.
9. Confirm measured Worker CPU time is safely below the current Workers Free 10 ms per-request CPU limit. Do not enable the endpoint if it consistently exceeds that limit; do not upgrade or activate a paid plan without separate approval.
10. Obtain explicit approval for every required secret/configuration change and any deployment or remote D1 action.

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
- Empty, ASCII-whitespace-only, NUL-containing, ill-formed UTF-16 and over-limit issuer, subject and email claims.
- Astral Unicode subject values at 254, 255 and 256 code points; verify code-point rather than UTF-16-unit counting.
- Exact persisted subject read-back equality; no trimming, case conversion or Unicode normalization.
- Canonical issuer equality to `URL.origin`, including rejection of non-canonical allowlist forms.
- Subject comparison is exact and case-sensitive; no trimming, lowercasing or truncation.
- A valid JWT with the wrong allowlist subject is denied and performs zero writes.
- A missing `iat` is rejected.
- A non-numeric `iat` is rejected.
- A signed token whose `iat` is more than five seconds in the future is rejected; test the exact five-second future boundary against the pinned JWT library and configured `clockTolerance: 5`.
- A token older than the Project Owner-approved maximum token age is rejected.
- Define and test the exact age boundary: an age equal to the approved maximum is accepted; an age greater than the maximum is rejected. Do not apply clock tolerance to extend the maximum-age limit.
- Confirm that the maximum-age check limits time since token issuance and does not establish a recent identity-provider login.
- A signed email claim is not treated as proof of email verification unless the selected Cloudflare Access claim contract explicitly establishes it.
- The route invokes `verifyCloudflareAccessRequest(request, config)` without passing `options.keySet`; test-only key injection cannot be supplied through request data, environment configuration or production route dependencies.
- Before live bootstrap, the separately approved staging test proves real Access header delivery and remote JWKS retrieval under the deployed Static Assets Worker; local injected-key tests are not sufficient.

### Request boundary

- GET, HEAD, PUT, PATCH, DELETE and OPTIONS cannot execute bootstrap.
- Missing, malformed, cross-origin or mismatched Origin is denied.
- With the feature disabled or required configuration missing/malformed, a non-POST request returns 404 before method handling; no `Allow` header is emitted and no D1 read/write occurs.
- Cross-site `Sec-Fetch-Site`, form-encoded submissions, unsupported content types, oversized body and unexpected fields are denied.
- No permissive CORS headers; no-store response headers are present.
- Browser-supplied issuer, subject, email, role, status, admin ID or completion state is ignored/rejected.

### Database and lifecycle

- Empty database: exactly one active Owner and exactly one successful marker commit.
- Existing active Owner: request refused; no additional Owner and no marker.
- Existing disabled Owner: request refused; no additional account and no marker.
- Existing Editor or Reviewer row, active or disabled: request refused; no additional account and no marker.
- Conditional plain `INSERT ... SELECT ... WHERE NOT EXISTS` is tested; no conflict clause is present.
- Existing marker with Owner active: request refused.
- Existing marker with Owner disabled: request refused; never reopen bootstrap.
- Exact issuer/subject uniqueness conflict: full rollback and generic failure.
- Owner insert constraint failure: no Owner and no marker.
- Audit insert/trigger/foreign-key failure after Owner insert: Owner insert rolls back.
- Batch failure before commit: no success response and no partial write.
- Simulated throw/timeout after commit: reconciliation read detects the committed Owner+marker and prevents retry/duplicate bootstrap.
- First reconciliation read finds neither row, delayed second read finds both matching rows: treat as completed, do not retry, and trigger shutdown.
- First reconciliation read fails or finds only one row: return a generic indeterminate result, stop further attempts, require controlled investigation and do not retry.
- First reconciliation read finds neither row and delayed second read finds only one row, fails, or disagrees: generic indeterminate result; stop and require controlled investigation.
- Both reconciliation reads find neither row: return generic indeterminate result, do not retry in the request handler, and require operator review after the response.
- The delay is an explicit implementation parameter and its selected value/behaviour is covered by deterministic local failure-reconciliation tests before implementation acceptance.
- In-batch trailing SELECTs and per-statement `meta.changes` are asserted.
- Denied attempts produce zero D1 audit writes; disabled feature returns 404 without D1 access.
- Two or more concurrent eligible requests: exactly one batch may commit one Owner and one marker; all losing attempts leave no extra Owner.
- Repeat request after success: no mutation.
- Marker actor ID, target ID, issuer and subject match the new Owner exactly.
- No token, cookie, secret or unnecessary personal data appears in audit rows, logs or responses.
- Verify behaviour with the actual pinned Wrangler version and disposable local D1; record exact versions, command results and test counts.

The tests must prove the actual implementation's SQL statement ordering and batch rollback behaviour. Merely mocking `DB.batch()` is insufficient for the atomicity and trigger claims.

## 10. Acceptance criteria for the specification and later implementation

### Specification acceptance (this task)

- [ ] Claude independently reviews the revised complete specification; the post-merge PR #37 findings and their dispositions are recorded without claiming a pre-merge review.
- [ ] ADR-0002 Design G boundaries and the limitations of migration 0004 are represented accurately.
- [ ] Claim validation matches SQLite code-point length, NUL and ASCII-whitespace constraints; malformed Unicode is rejected and exact subject round-trip is tested.
- [ ] Email is treated as unverified profile metadata unless the selected provider claim contract proves verification.
- [ ] The transaction refuses any pre-existing `admin_users` row, uses a plain conditional INSERT with no conflict clause, checks per-statement results and performs trailing read-back SELECTs in the same batch.
- [ ] A thrown batch error is reconciled before any response or retry; ambiguous state stops the operation.
- [ ] The specification makes a separately approved, audited Owner-recovery design a hard prerequisite for live bootstrap; that recovery design itself remains separately unapproved.
- [x] Token `iat`/maximum-age policy is decided: require numeric `iat`, reject values more than five seconds in the future and enforce a maximum age (**policy decided; maximum value pending**).
- [ ] The production route cannot pass the test-only `options.keySet` injection point.
- [ ] The approved staging test and Free-plan CPU measurement are documented as pre-live gates; neither is performed or authorised by this documentation task.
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
- [ ] Any pre-existing admin account, regardless of role or status, blocks bootstrap.
- [ ] Success marker and Owner attribution match exactly.
- [ ] Generic responses, no-store, redaction and privacy requirements pass.
- [ ] Normal Owner authentication and server-side role lookup are independently implemented and verified before live bootstrap.
- [ ] Independent security review and CI pass; Project Owner explicitly approves merge.
- [ ] Any Cloudflare configuration, secrets, remote D1, deployment, billing or paid service has its own separate approval.

## 11. Explicit non-scope and next handover

This specification creates no endpoint, route, handler, SQL, migration, test, environment variable, secret, Cloudflare policy or database record. It does not grant an implementation owner authority to perform live bootstrap.

After Claude's independent review, resolve findings and obtain the Project Owner's acceptance of this specification. Only then create a separate implementation task with exactly one implementation owner, a different independent reviewer, exact base SHA, branch, dependencies and acceptance criteria. The implementation owner may be ChatGPT or Claude according to capability and availability; neither has a permanent exclusive role.

**Hard approval boundary:** no endpoint implementation, local D1 writes/migrations, remote D1 operation, Cloudflare Access configuration, secrets, deployment, billing or paid services are authorised by this specification or by the documentation PR that carries it.
