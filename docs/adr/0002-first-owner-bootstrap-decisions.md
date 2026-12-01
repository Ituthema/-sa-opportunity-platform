# ADR-0002: First-Owner Bootstrap Security and Lifecycle Decisions

- **Status:** Owner-selected Design G (audit-table completion marker); migration 0003 and the rowid correction in migration 0004 are merged and locally validated. D-6 policy A and the D-7 pre-live recovery gate were recorded on 2026-12-01; the D-6 maximum-age value, separately approved recovery design/runbook, bootstrap endpoint and other live operational prerequisites remain outstanding.
- **Decision date:** 2026-11-30 (Design G supersession; see D-2)
- **Original decision task:** `STAGE4B-OPTION-E-ADR-RECONCILIATION`  
- **Documentation follow-up:** `COORD-ADR0002-FOLLOWUP`
- **Decision authority:** Repository Owner
- **Recorded by:** ChatGPT, Lead Technical Coordinator
- **Reviewer:** Claude (independent review required before merge)
- **Verified base:** `main@118338f2e17bcecddab028f7783fb652de6645e6`
- **Related design:** `docs/STAGE_4B_FIRST_OWNER_BOOTSTRAP_DESIGN.md`
- **Related security review:** PR #21, merged into `main`
- **Related coordination reconciliation:** PR #22, merged into `main`

## 1. Context

The platform needs a narrowly controlled way to create its first local Owner when no existing Owner is available to authorise the operation. The existing Cloudflare Access JWT verifier is isolated and is not connected to an admin route. The current D1 migration creates the admin identity and audit tables, but it does not implement the bootstrap-completion guard, bootstrap endpoint, local identity mapping or server-side role enforcement.

The repository is public and the initial development budget is R0.00. Human approval remains mandatory. This ADR records the Owner's approval of the recommended bootstrap design direction; it does not authorise implementation, Cloudflare configuration, secret creation, a migration, remote D1 access or deployment.

## 2. Decisions

### D-1 — Temporary Access-protected bootstrap with exact identity allowlisting

**Approved direction.**

The bootstrap operation must be protected by both:

1. A narrowly scoped Cloudflare Access application/policy as the outer access gate; and
2. Independent server-side verification of the signed `Cf-Access-Jwt-Assertion` using the existing verifier contract.

The freshly verified issuer and subject must exactly match a temporary, operator-configured one-time allowlist. Email, email domain, display name, browser-submitted identity and unsigned Access headers must not be used as the allowlist identity key.

The operation must also require an explicit bootstrap-enabled configuration, POST-only state-changing handling, strict same-origin/CSRF protection, bounded input and fail-closed handling. The allowlist and enable setting must be configured outside source control through a separately approved configuration/secret process. No real identity, issuer-specific subject, email, token or secret may be committed to this public repository.

A valid Access JWT proves an external identity only. It does not grant a local Owner role; the application must still create and verify the corresponding local Owner record.

### D-2 — One-time successful bootstrap-completion audit marker (Design G)

**Owner-selected direction: Design G.** On 2026-11-30, the Repository Owner directed that Design G — an audit-table completion marker protected by a success-scoped unique index and triggers — supersede the hardened Option E direction recorded in the 2026-11-29 ADR amendment and PR #28. PR #30 implemented Design G in migration `0003_bootstrap_completion_guard.sql` and merged it as `5c4dfd2a82a21190bd48322c1b5ba35e2abe3fa6`.

Design G is deliberately narrower than Option E. It protects the existence and integrity of one successful `admin.bootstrap_completed` audit event. It does **not** create the separate `admin_bootstrap` singleton table, and it does **not** by itself enforce that only one Owner record can exist or prove that the Owner represented by the event was the first Owner ever created. Project documentation, task descriptions and future implementation must not describe Design G as providing those stronger guarantees.

The implemented controls are:

1. **Success-scoped uniqueness.** A partial unique index permits at most one audit event whose action is `admin.bootstrap_completed` and whose outcome is `success`. Denied and failure outcomes do not consume the successful marker.
2. **First marker attribution.** A trigger requires the first successful marker to identify an existing active Owner as both actor and target, with the actor issuer and subject matching that Owner's stored identity.
3. **Duplicate rejection.** A trigger rejects a second successful completion event. The unique index provides an additional database constraint.
4. **Completion-event immutability.** Triggers reject UPDATE and DELETE of the successful completion event and reject INSERT OR REPLACE attempts that collide with its declared ID. Migration 0004 rebuilds the audit table as `WITHOUT ROWID`, removing `rowid`, `_rowid_` and `oid` as alternate conflict targets.
5. **Ordinary DML boundary.** These controls protect against ordinary application DML and concurrent duplicate marker attempts. They are not tamper-proof against a privileged database operator who can alter or drop schema objects.

**Important guarantee boundaries and review findings**

- **Not an Owner-count guard.** Plain inserts into `admin_users` remain possible. A second Owner can therefore be created through direct database DML even after the completion marker exists. Design G guarantees at most one successful completion marker, not at most one Owner. Any later administrator/Owner creation policy must be enforced by a separately reviewed application authorisation workflow and, if the product requirement is to prohibit multiple Owners at the database layer, by a separately designed database invariant.
- **Not proof of the first Owner.** The marker trigger checks that its actor and target identify an active Owner; it does not establish that no other Owner already exists or that the referenced Owner was created by the same bootstrap operation. If an eligible Owner already exists, a standalone first completion-event insert can satisfy the trigger. The application bootstrap operation must therefore insert the intended Owner and its completion event in one atomic D1 `batch()`, and must not present the database trigger alone as proof that the operation was the first Owner creation.
- **Atomicity belongs to the caller's batch.** Local tests exercise the intended Owner-plus-event batch and rollback cases. The schema does not independently force two statements to be issued in one batch. Any future bootstrap endpoint must use one D1 batch and fail closed; that endpoint is not implemented by PR #30.
- **Rowid correction completed.** PR #33 added migration `0004_admin_audit_events_without_rowid.sql`, rebuilding `admin_audit_events` as `WITHOUT ROWID` and removing the undefined `NEW.rowid` dependency rather than relying on a sentinel. The migration preserves the declared columns, constraints, foreign key, indexes, Design G marker index and five relevant triggers. CI run #119 (`46458826817`) passed on the reviewed PR head: 132/132 tests, zero Astro diagnostics, migration 0004 applied to disposable local D1, and build succeeded. ChatGPT's post-merge source review is recorded in PR #33 comment #7286016915 and found no blocking defects. Claude's separate review of PR #33 remains unrecorded/pending. The rowid assumption is no longer an open technical blocker, but this evidence is local CI only; no remote D1 or production validation is implied.
- **Concurrency evidence is local only.** PR #30's concurrent-attempt test exercises the disposable local D1 runtime through pinned Wrangler `4.161.0`. It is evidence for that local test environment only; it is not a production/remote-D1 concurrency test and no remote D1 operation has been performed or authorised.
- **Schema-operator boundary.** A privileged operator able to alter the schema can drop or modify the index/triggers and bypass these protections. The design is not cryptographic or privileged-operator-proof immutability. Unrelated and non-success audit events remain editable/deletable by design.

**Verification evidence and acceptance status**

- PR #30 changed only `migrations/0003_bootstrap_completion_guard.sql`, `tests/admin-schema.test.js` and `tests/bootstrap-guard.test.js`.
- GitHub Actions CI run [#46398016838](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/46398016838) completed successfully for PR head `23262033be1e46a9557a10ad42d4098b79f79923`; its validation job completed successfully.
- The test suite uses disposable local D1 and synthetic identities. No remote D1, Cloudflare Access configuration, secrets, deployment, billing or paid service was used.
- CI success is not independent security acceptance. PR #30 was merged without a submitted GitHub independent-review record. The post-merge review identified the design/documentation mismatch and the rowid assumption described above.
- The original Option E acceptance criteria requiring a separate singleton guard row are superseded by the Owner's Design G decision. The stronger claim that the database enforces a sole/first Owner is **not** satisfied by Design G. Do not mark the full first-Owner lifecycle as accepted until the Owner has explicitly accepted this narrower guarantee and the endpoint, token-age, recovery and operational gates are resolved.

**Required follow-up before bootstrap endpoint work**

1. Keep Issue #25 and the shared task register aligned with this Design G scope and its limitations.
2. Implement no bootstrap endpoint until the revised endpoint specification is independently reviewed and explicitly accepted by the Project Owner.
3. Ensure the future endpoint uses database-compatible Unicode claim validation, exact canonical issuer/subject allowlisting, no production use of the test-only JWKS injection point, a plain conditional insert that refuses any pre-existing admin row, and one atomic D1 batch with per-statement checks and trailing read-back SELECTs.
4. Resolve the token iat/maximum-age policy by explicit Project Owner decision before endpoint implementation is accepted.
5. Require an independently reviewed, audited Owner-recovery design before any live bootstrap; recovery must never reopen first-Owner bootstrap.
6. Require the separately approved Static Assets staging verification in ADR-0001 and measured Workers Free CPU usage below the 10 ms per-request limit before live use.
7. If the requirement remains that the database itself must prevent multiple Owner records or prove the first Owner, stop and obtain a new explicit Owner design decision; Design G does not meet that requirement.
8. Keep remote D1, Cloudflare Access configuration, secrets, staging/production deployment, billing and paid services behind their existing separate approval gates.

Migration 0004 resolves the documented rowid conflict-handling defect on the pinned local D1/Wrangler evidence above. No documentation change authorises live operations.
### D-3 — The new Owner is the bootstrap audit actor

**Approved direction.**

The newly created Owner is recorded as `actor_admin_id` for the `admin.bootstrap_completed` event. The event also records the exact freshly verified issuer and subject as the actor identity, with the new Owner as the target.

The event's action name and documentation must make clear that this is a bootstrap exception: it records the authenticated human who initiated the first-Owner creation, but it does **not** imply that a pre-existing Owner approved the operation. Do not invent a prior Owner, fabricate an approval event or use an ambiguous system actor when the initiating human identity has been verified.

The Owner insert must precede the audit insert within the same atomic D1 batch so the audit actor foreign key can reference the newly created Owner. If either insert fails, neither may persist.

### D-4 — Remove the temporary bootstrap route after successful first-Owner creation

**Approved direction.**

After the first Owner has been created and the operator has verified that normal Owner authentication and role lookup work, remove the temporary bootstrap route in a separate reviewed change. Also remove the temporary issuer/subject allowlist and disable the bootstrap-enabled setting immediately after success.

The permanent database completion guard must remain. Route removal must not weaken the database invariant or replace a separately approved Owner recovery process. Recovery after bootstrap must never reopen first-Owner creation.

The route-removal change must be reviewed independently. The route must not be retained indefinitely merely because it is expected to remain inert.

### D-5 — Cloudflare Access must remain within the R0.00 budget

**Approved constraint.**

Cloudflare Access may be used only if the required policy and identity-provider capabilities are available on the account's Free plan and within the expected administrator count. No paid plan, add-on, billing activation or upgrade is approved.

The actual Cloudflare dashboard must be checked before any configuration work. Public pricing or documentation is not proof of the account's current plan, eligibility or enabled features. If the required capability would incur a charge, stop and obtain a separate explicit Owner decision. Do not configure anything as part of this ADR.


### D-6 — Bootstrap token age (Owner decision recorded 2026-12-01)

**Owner decision: Option A — require a numeric `iat` and enforce a bootstrap-specific maximum token age.** The bootstrap request must reject a missing or non-numeric `iat`, reject an `iat` more than five seconds in the future (the configured `clockTolerance: 5`), and enforce a maximum token age. The maximum-age value is deliberately **unset**; it must be verified as compatible with the actual Cloudflare Access session and re-authentication policy, then chosen and approved by the Project Owner before implementation acceptance.

The current verifier does not yet require `iat` or enforce a maximum token age; this remains an implementation gap. An `iat`-based maximum limits time since the application token was issued; it does **not** prove a recent identity-provider login. Cloudflare documents that an expired application token is automatically renewed while the global session remains valid and the user continues to pass Access policy, without identity-provider re-authentication. Cloudflare's documented defaults are 24 hours for both application and global session duration, but the actual account/application/policy settings must be checked before selecting a value; defaults are not evidence of this account's configuration. See [Cloudflare Access session management](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/).

The five-second future-`iat` allowance is separate from the maximum-age limit. The maximum-age comparison is inclusive: accept an age equal to the approved maximum and reject an age greater than it. Do not apply clock tolerance to extend the maximum-age limit. The implementation task must test both sides of this exact boundary after the Project Owner approves the value.

### D-7 — Owner-recovery gate before live bootstrap (accepted 2026-12-01)

**The Project Owner accepts this gate:** before any live first-Owner bootstrap, a separately approved, independently reviewed and audited Owner-recovery design and private runbook must exist. Recovery must never reopen, reuse or weaken the first-Owner bootstrap route or completion marker. This is a pre-live operational gate, not a prerequisite for local endpoint implementation or tests.

No recovery design is selected, approved or authorised by accepting this gate. `STAGE4B-OWNER-RECOVERY-DESIGN` remains Proposed / unassigned and requires its own separately approved scope before design work begins.

## 3. Implementation and operational gates

These decisions settle the design direction only. They do not authorise implementation or live operations.

Before implementation is accepted:

- Create a separate, narrowly scoped implementation task with one named implementer and a different reviewer.
- Implement the migration/guard and local-only tests first; do not connect a bootstrap route until the guard passes.
- Confirm identity claim validation matches SQLite code-point length, NUL and ASCII-whitespace constraints; reject ill-formed UTF-16; preserve and read back the exact subject without normalisation.
- Implement numeric `iat` enforcement and a maximum token age only after the Project Owner verifies and approves a value compatible with the actual Access session and re-authentication policy; the current verifier's missing-`iat`/maximum-age behaviour is an implementation gap.
- Ensure production route code never passes the verifier's test-only options.keySet injection argument.
- Refuse bootstrap if any admin_users row exists, regardless of role or status; use a plain conditional INSERT ... SELECT ... WHERE NOT EXISTS with no conflict clause.
- Verify D1 batch write results and trailing SELECT postconditions; reconcile thrown/ambiguous batch outcomes before response or retry.
- Require the approved Static Assets staging proof and measured Workers Free CPU below 10 ms before live use.
- Satisfy the accepted D-7 gate by obtaining a separately approved, independently reviewed and audited recovery design and private runbook before live bootstrap; recovery must never reopen first-Owner bootstrap.
- Verify the Owner insert and completion event are atomic.
- Test failure, concurrency, duplicate attempts and disabled-Owner scenarios.
- Review the actual diff, test evidence and CI independently.

The following remain separate explicit approval gates:

- Cloudflare Access application or policy configuration.
- Creation or modification of secrets and environment configuration.
- Any staging deployment or live identity-provider test.
- Any remote D1 migration or remote D1 data operation.
- Production deployment.
- Any paid service, billing activation, add-on or plan upgrade.

No such action is authorised by this ADR.

## 4. Scope and effect on the earlier design proposal

This ADR resolves the four Owner decisions listed in section 7 of `docs/STAGE_4B_FIRST_OWNER_BOOTSTRAP_DESIGN.md` and adds the R0.00 Access-plan constraint. Read the earlier design together with this ADR; where its section 7 labels these decisions as open, this ADR supersedes that open-decision status.

All other requirements and prohibitions in the earlier design remain in force, including explicit operator initiation, fresh server-side JWT verification, exact identity binding, minimal data retention, no automatic first-login provisioning, no hard-coded identity, no public/reusable endpoint and no hidden recovery bypass.

## 5. Work not performed

- No application code, route, migration or SQL trigger/index was created.
- No local or remote D1 database was modified.
- No Cloudflare Access application, policy, secret or account setting was configured.
- No staging or production deployment was performed.
- No billing or plan change was made.
- No real identity, token, email or production data was used.
- No local D1 tests were run as part of this documentation-only decision record.

## 6. Task handover and acceptance

**Task:** `STAGE4B-BOOTSTRAP-DECISIONS`  
**Implementer:** ChatGPT  
**Reviewer:** Claude (when available)  
**Scope:** This ADR only; no code, SQL, tests or infrastructure.  
**Dependencies:** Owner approval received; PR #21 security-readiness findings; merged PR #22 coordination baseline.  
**Acceptance criteria:**

1. All four Owner decisions are stated unambiguously.
2. The D1 guard is explicitly conditional on successful local D1 tests.
3. Actor attribution and route shutdown lifecycle are explicit.
4. The R0.00 / Free-plan constraint and separate approval gates are preserved.
5. No implementation or live-operation authority is implied.

The next technical task, after this ADR is independently reviewed and merged, should be a separate local-only bootstrap database guard and test implementation. Claude is the default implementation owner when available; ChatGPT should independently review the actual diff and test evidence. The admin application layer remains blocked until its separate authentication, identity mapping and server-side role-enforcement requirements are implemented and reviewed.
