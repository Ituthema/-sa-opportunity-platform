# Admin D1 audit atomicity and Owner invariant proof

**Task:** [Issue #93](https://github.com/Ituthema/-sa-opportunity-platform/issues/93)  
**Parent design:** [Issue #76](https://github.com/Ituthema/-sa-opportunity-platform/issues/76)  
**Status:** Candidate local-D1 proof harness submitted in [PR #94](https://github.com/Ituthema/-sa-opportunity-platform/pull/94). First CI attempt failed because D1's SQL authorizer rejects `sqlite_version()`; this was a test-instrumentation failure, not a demonstrated failure of the transaction/trigger patterns. The probe was removed; rerun exact-head CI before assessing proof outcomes.  
**Boundary:** Synthetic disposable local D1 only. This report is not production migration approval or proof of remote D1 equivalence.

## 1. Objective and safety boundary

This proof evaluates the database behaviours required by the accepted admin-account design before any runtime account-management implementation or production migration is considered.

The test harness:
- copies the repository's four existing migration files into a temporary project directory;
- applies them to a disposable local D1 database using the repository-pinned Wrangler CLI;
- opens the local database with Wrangler's platform proxy and `remoteBindings: false`;
- creates a fresh copy of the migrated fixture for each test;
- uses synthetic identities and test-only candidate triggers;
- removes the temporary directory after the test suite.

It does not use the repository's persisted `.wrangler` state, remote D1, production migration files as a write target, Cloudflare Access, secrets, live identities, or production data.

## 2. R-1 — ordered state transition and conditional audit

The candidate batch executes the guarded account transition first:

```sql
UPDATE admin_users
SET status = 'disabled'
WHERE id = ?
  AND status = 'active'
  AND role = 'editor';
```

The next statement inserts a success event only when the immediately preceding DML statement changed exactly one row:

```sql
INSERT INTO admin_audit_events (
  id, actor_admin_id, actor_issuer, actor_subject,
  action, target_type, target_id, outcome
)
SELECT ?, ?, ?, ?, ?, 'admin_user', ?, 'success'
WHERE changes() = 1;
```

The proof must establish, on the pinned local D1 runtime, that:
1. one matching transition creates one success audit event;
2. a zero-row transition creates no success audit event;
3. an audit INSERT trigger failure rejects the batch and rolls back the preceding account UPDATE;
4. an audit immutability trigger failure in a later batch statement rolls back an earlier account UPDATE.

The implementation deliberately uses the ordered batch rather than separate requests or interactive transaction-control statements. The proof result is limited to the exact local D1 runtime exercised by CI.

## 3. R-2 — denial telemetry separation

The fixture demonstrates separation by placing synthetic denial telemetry in a distinct `admin_denial_telemetry` table and asserting that the immutable `admin_audit_events` table remains empty.

This is only a proof of table separation. It does not select a production telemetry sink, retention duration, deletion policy, rate limiter, or Issue #72 decision. No privileged bypass of audit immutability is introduced.

## 4. Candidate database invariants

### 4.1 Immutable audit ledger

Two candidate triggers use `RAISE(ABORT, ...)` to reject every UPDATE and DELETE against `admin_audit_events`. The suite checks both direct rejection and rollback when an audit UPDATE aborts a batch after an earlier account UPDATE.

This is database-trigger-enforced append-only behaviour for ordinary DML. It is not cryptographic immutability and does not protect against a privileged schema operator who can alter or drop triggers.

### 4.2 Last active Owner

Candidate BEFORE UPDATE and BEFORE DELETE triggers reject an operation that would demote, disable or delete the final active Owner. The trigger evaluates the active-Owner count within the same SQLite write transaction.

The suite tests:
- demotion of the sole active Owner;
- disablement of the sole active Owner;
- deletion of the sole active Owner;
- two competing attempts against two active Owners, requiring exactly one transition to commit and one active Owner to remain.

The competing-statement test uses the local D1 proxy's serialized statement execution; it is not evidence of simultaneous parallel transactions. A separate single-statement multi-row UPDATE and multi-statement batch test now exercise the invariant across both Owners. These results must be read from the exact-head CI run. A local result does not establish remote D1 or production concurrency behaviour.

## 5. Test matrix and evidence

| Proof point | Test | Expected assertion | Current evidence |
|---|---|---|---|
| Runtime identification | Logs Node and pinned Wrangler; records SQLite engine version as unavailable through local D1 SQL API | Node 22.23.4; Wrangler 4.161.0; SQLite version not exposed | Baseline run 50665161256 / run #354 passed on exact head `84c8979f36ec6b66af889fe714bc877a3e6a431d`; new-head rerun required |
| R-1 success | Ordered guarded UPDATE + `changes() = 1` audit INSERT | Account disabled; one success event | Baseline suite pass (run #354); new-head rerun required |
| R-1 zero-row | Guarded UPDATE matches no row | No success event | Baseline suite pass (run #354); new-head rerun required |
| R-1 audit INSERT abort | Candidate BEFORE INSERT trigger rejects audit | Exact `proof audit insert rejected` error; account remains active | Baseline suite pass (run #354); new-head rerun required |
| R-1 audit UPDATE rollback | Audit UPDATE trigger rejects later batch statement | Exact immutability trigger error; earlier account UPDATE rolled back | Baseline suite pass (run #354); new-head rerun required |
| Audit UPDATE/DELETE | Candidate immutability triggers | Both rejected with the expected proof trigger message; event preserved | Baseline suite pass (run #354); new-head rerun required |
| R-2 separation | Synthetic denial telemetry in separate table | Telemetry row exists outside audit ledger; no denial audit row | Baseline suite pass (run #354); new-head rerun required |
| Last Owner | Demote, disable and delete sole active Owner | Each rejected by its intended Owner trigger | Baseline suite pass (run #354); new-head rerun required |
| Competing Owner statements | Two competing serialized local-D1 statements | One succeeds, one is rejected by Owner guard; one active Owner remains | Baseline suite pass (run #354); new-head rerun required |
| B-2 Owner REPLACE by id | `INSERT OR REPLACE` conflicts with active Owner primary key | BEFORE INSERT guard rejects; original Owner remains | Added after baseline; pending exact-head CI |
| B-2 Owner REPLACE by identity | `INSERT OR REPLACE` conflicts with active Owner issuer/subject pair | BEFORE INSERT guard rejects; original Owner remains | Added after baseline; pending exact-head CI |
| B-2 audit REPLACE | `INSERT OR REPLACE` conflicts with audit event id | BEFORE INSERT guard rejects; original audit event remains | Added after baseline; pending exact-head CI |
| T-3 multi-row UPDATE | One UPDATE targets both active Owners | Statement aborts atomically; both Owners remain active | Added after baseline; pending exact-head CI |
| T-3 multi-statement batch | Ordered batch demotes each Owner | Batch rejects with intended guard message; both Owners remain active | Added after baseline; pending exact-head CI |

**Baseline evidence limitation:** run #354's GitHub job and `npm test` step both report success, but the connector did not expose raw test stdout. The nine baseline test cases are therefore recorded as covered by the successful test step, not as separately inspected log lines. The four new B-2/T-3 tests and stronger B-3 error assertions have not yet run in CI.

The harness now adds candidate BEFORE INSERT guards to close the SQLite REPLACE conflict path: an active Owner cannot be replaced by either primary-key or issuer/subject conflict, and an existing audit event id cannot be replaced. These are candidate trigger behaviours only; the new tests must pass on the exact PR head before the guards are treated as proven.\n\nThe test suite also relies on the existing migration chain and its schema constraints. The PR's exact-head CI must complete before any row above is changed from pending to passed or failed.

## 6. Toolchain and compatibility record

- Node engine declared by `package.json`: `>=22.23.4`.
- Wrangler pinned by `package.json`: `4.161.0`.
- Local D1 binding: Wrangler platform proxy with `remoteBindings: false`.
- SQLite engine version: not exposed by the local D1 SQL API. The initial attempt to call `SELECT sqlite_version()` was rejected by D1's SQL authorizer (`D1_ERROR: not authorized to use function: sqlite_version`). The test now records this as unavailable rather than attempting a prohibited function.
- CI workflow: `.github/workflows/ci.yml`, running `npm run validate`.

Do not infer the SQLite engine version from a separate system SQLite binary or bypass D1's SQL authorizer for introspection. Record the exact Node and Wrangler versions and explicitly retain the SQLite engine version as unavailable unless Cloudflare documents a supported way to obtain it.

## 7. First CI failure and correction\n\nThe first full CI run reached the test suite. The new runtime-identification test failed before exercising its other proof assertions because it called `SELECT sqlite_version()`, which the local D1 SQL authorizer rejects. This is an instrumentation incompatibility. The test has been changed to record Node and pinned Wrangler versions and to state that the SQLite engine version is not exposed through the local D1 SQL API. The Node.js 20 deprecation annotation for `actions/checkout@v4` and `actions/setup-node@v4` is a separate warning; it was not the cause of the test failure.\n\nThe rerun must establish whether the substantive D1 tests pass.\n\n## 8. Decision status

**No technical proof is claimed yet.** The candidate harness and triggers are submitted for CI execution and independent review. Mark each proof point proven only after the exact final PR head passes the relevant test and the test output has been inspected.

If any concurrency, trigger, rollback or D1 compatibility assertion fails, record it as a blocking finding. Do not weaken or waive the assertion to obtain a green CI result. Correct the pattern or document the unresolved limitation and stop before any later runtime/migration task.

## 9. Follow-up boundary

A successful local proof may inform a later, separately authorised implementation specification. It does not authorise:
- application routes, middleware, account lifecycle endpoints or auth helper changes;
- production schema or migration changes;
- remote D1 reads, writes or migrations;
- Cloudflare Access configuration, secrets or live identity operations;
- first-Owner bootstrap, Owner recovery or account provisioning;
- staging or production deployment;
- billing or paid services.

Any such work requires its own task scope, independent review and explicit Project Owner authorisation.
