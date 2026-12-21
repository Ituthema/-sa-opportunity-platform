# Admin D1 audit atomicity and Owner invariant proof

**Task:** [Issue #93](https://github.com/Ituthema/-sa-opportunity-platform/issues/93)  
**Parent design:** [Issue #76](https://github.com/Ituthema/-sa-opportunity-platform/issues/76)  
**Status:** Candidate local-D1 proof harness and tests are present in [PR #94](https://github.com/Ituthema/-sa-opportunity-platform/pull/94). B-4 guard and regression-test changes passed CI run #362 (`50828125650`) on commit `7712214a47bdac2cb5165f03e2750f64426857cb`. B-5 was identified during follow-up review after run #362: an `UPDATE OR REPLACE` setting the final active Owner's `status` to `NULL` can invoke the column default after the BEFORE UPDATE trigger evaluates its predicate. The predicate has been corrected and a local-D1 regression test added; exact-head CI run #364 (`50829620758`) succeeded on commit `88dc43a46a8f4bbc2d78ea6de707891fe8dd7505`. The connector does not expose raw per-test output, so record suite-level CI results without claiming individual assertion output was inspected. Record the final accepted head and run ID in the PR merge comment and Issue #93 closing comment after final review.  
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


### 4.3 REPLACE conflict guards

The candidate `admin_users` table from migration `0002_admin_users_and_audit_events.sql` is a rowid table (it is not declared `WITHOUT ROWID`). The suite therefore checks all three collision keys that can replace an existing active Owner:

- **BEFORE INSERT:** rejects a new row that conflicts with an active Owner's primary-key `id`, unique `identity_issuer/identity_subject` pair, or hidden `rowid`. The rowid case is tested with an explicitly supplied rowid. SQLite may expose `NEW.rowid` as `-1` in a BEFORE INSERT trigger when no rowid is supplied; the suite also checks that an ordinary implicit-rowid insert remains permitted.
- **BEFORE UPDATE:** rejects an update that would collide with another active Owner on `id`, issuer/subject, or `rowid`. The check excludes the row being updated so ordinary edits to an Owner remain possible.
- **Audit BEFORE INSERT:** rejects an incoming audit event that conflicts with an existing audit-event id.

The tests exercise `INSERT OR REPLACE` by all three Owner collision keys and `UPDATE OR REPLACE` by all three collision keys, then verify that the original Owner and editor rows remain. They also verify that ordinary Owner/editor updates and a normal insert without an explicit rowid remain permitted.

**B-5 — NULL before NOT NULL default substitution:** the last-Owner UPDATE guard must use a NULL-safe predicate: `(NEW.role IS NOT 'owner' OR NEW.status IS NOT 'active')`. Do not use `NOT (NEW.role = 'owner' AND NEW.status = 'active')`: when `NEW.status` is NULL, that expression evaluates to NULL and a BEFORE trigger's WHEN condition does not fire. Under `UPDATE OR REPLACE`, the subsequent NOT NULL conflict can substitute the column default (`'disabled'`), removing the final active Owner. The regression test runs `UPDATE OR REPLACE admin_users SET status = NULL WHERE id = 'owner-1'`, expects the final-Owner trigger error, and verifies that the row remains Owner/active. This case must pass in the exact-head local D1 run.

Claude's B-4 and B-5 reproductions used plain SQLite 3.45.1 with simplified schemas; neither reproduction was performed in D1. The repository's separate local-D1 regression coverage is evidenced by its CI runs, not by Claude's standalone reproductions.

These guards protect collisions with an already-active Owner only. They do not establish a general prohibition on SQLite `REPLACE`, do not prevent every possible way of changing Owner status or role, and do not prevent a non-Owner row from being promoted to Owner when no active-Owner key collision occurs. A later application implementation specification should prohibit `REPLACE` in application SQL and enforce that rule with a CI scan. This local proof makes no claim about remote D1 equivalence.

## 5. Test matrix and evidence

| Proof point | Test | Expected assertion | Current evidence |
|---|---|---|---|
| Runtime identification | Logs Node and pinned Wrangler; records SQLite engine version as unavailable through local D1 SQL API | Node runtime reported by the test; Wrangler pin 4.161.0; SQLite version unavailable through local D1 SQL API | CI run #357 (`50823468891`) completed successfully and is listed for reviewed commit `387128338510aedcfa3196500a419cefb2175b66`; raw test stdout was not exposed |
| R-1 success and zero-row | Ordered guarded UPDATE + `changes() = 1` audit INSERT; no-match case | One matching transition creates one success event; zero-row transition creates none | Run #357 successful; individual assertion output unavailable |
| R-1 audit failure and rollback | Audit INSERT and later audit UPDATE trigger aborts | Intended proof-trigger errors; preceding account UPDATE rolled back | Run #357 successful; individual assertion output unavailable |
| Audit immutability | Direct UPDATE and DELETE | Both rejected with intended trigger message; event preserved | Run #357 successful; individual assertion output unavailable |
| R-2 separation | Synthetic denial telemetry in separate table | Telemetry exists outside immutable audit ledger | Run #357 successful; individual assertion output unavailable |
| Last active Owner | Demote, disable and delete sole active Owner | Each rejected by intended Owner trigger | Run #357 successful; individual assertion output unavailable |
| Competing Owner statements | Two competing serialized local-D1 statements | One succeeds, one is rejected; one active Owner remains | Run #357 successful; individual assertion output unavailable |
| B-2 audit REPLACE | `INSERT OR REPLACE` conflicts with audit event id | BEFORE INSERT guard rejects; original audit event remains | Run #357 successful; individual assertion output unavailable |
| B-4 Owner INSERT REPLACE | `INSERT OR REPLACE` conflicts by Owner id, issuer/subject and hidden rowid | BEFORE INSERT guard rejects; original Owner remains | CI run #362 successful on `7712214`; raw per-test output unavailable |
| B-4 Owner UPDATE REPLACE | `UPDATE OR REPLACE` changes editor id, issuer/subject or rowid to collide with active Owner | BEFORE UPDATE guard rejects; Owner and editor remain | CI run #362 successful on `7712214`; raw per-test output unavailable |
| B-4 ordinary DML compatibility | Owner/editor email updates and insert without explicit rowid | Non-conflicting edits and ordinary implicit-rowid insert remain permitted | CI run #362 successful on `7712214`; raw per-test output unavailable |
| B-5 NULL status REPLACE | `UPDATE OR REPLACE` sets the sole active Owner's status to NULL | NULL-safe BEFORE UPDATE guard rejects; row remains Owner/active | CI run #364 successful on `88dc43a`; raw per-test output unavailable |
| T-3 multi-row UPDATE | One UPDATE targets both active Owners | Statement aborts atomically; both Owners remain active | Run #357 successful; individual assertion output unavailable |
| T-3 multi-statement batch | Ordered batch demotes each Owner | Batch rejects with intended guard message; both Owners remain active | Run #357 successful; individual assertion output unavailable |

**Evidence limitation:** GitHub reports amended-head run #357 as successful, but the connector did not expose raw test stdout. The test suite's assertions are therefore covered by the successful CI result at the suite level; individual assertion output was not separately inspected. Run #357 predates this report-only amendment, so the final documentation head still requires its own CI result.

## 6. Toolchain and compatibility record

- Node engine declared by `package.json`: `>=22.23.4`. The available CI job metadata confirms that the Node setup step succeeded but does not expose the selected runtime version; do not report `22.23.4` as an observed runtime version.
- Wrangler pinned by `package.json`: `4.161.0`.
- Local D1 binding: Wrangler platform proxy with `remoteBindings: false`.
- SQLite engine version: not exposed by the local D1 SQL API. The initial attempt to call `SELECT sqlite_version()` was rejected by D1's SQL authorizer (`D1_ERROR: not authorized to use function: sqlite_version`). The test now records this as unavailable rather than attempting a prohibited function.
- CI workflow: `.github/workflows/ci.yml`, running `npm run validate`.

Do not infer the SQLite engine version from a separate system SQLite binary or bypass D1's SQL authorizer for introspection. Record a Node version only when the workflow log exposes the selected runtime; retain the Wrangler package pin and explicitly state that the SQLite engine version is unavailable unless Cloudflare documents a supported way to obtain it.

## 7. First CI failure and correction

The first full CI run reached the test suite. The runtime-identification test failed because it called `SELECT sqlite_version()`, which the local D1 SQL authorizer rejects. This was an instrumentation incompatibility, not evidence that the transaction or trigger patterns failed. The probe was removed; the test records Node and Wrangler information available to the harness and explicitly states that the SQLite engine version is not exposed through the local D1 SQL API.

The Node.js 20 deprecation annotation for `actions/checkout@v4` and `actions/setup-node@v4` was a separate warning, not the cause of that failure.

The B-4 test changes and report were run in CI run #362 (`50828125650`) on commit `7712214a47bdac2cb5165f03e2750f64426857cb`; GitHub reports the run and its local-D1 validation job successful. The connector did not expose raw test stdout, so the report records the overall CI result without claiming individual assertion output was inspected. B-5 was identified during follow-up review after run #362; its NULL-safe predicate and regression test were then added. Exact-head CI run #364 (`50829620758`) succeeded on commit `88dc43a46a8f4bbc2d78ea6de707891fe8dd7505`, with the same limitation that raw test stdout was unavailable.

## 8. Decision status

The candidate harness, candidate triggers and test cases are present. GitHub reports successful CI run #362 for commit `7712214a47bdac2cb5165f03e2750f64426857cb`, covering the B-4 changes, and successful exact-head CI run #364 (`50829620758`) for commit `88dc43a46a8f4bbc2d78ea6de707891fe8dd7505`, covering B-5. The CI connector does not provide raw per-test output, so this report does not claim each assertion's output was separately inspected. Claude's independent review of the B-5 code/tests approved `88dc43a`; the documentation-only R-4 correction is now submitted for exact-head CI and Claude delta review. Record the final accepted head/run pair in the PR merge comment and Issue #93 closing comment.

The local evidence is limited to the disposable local D1 runtime exercised by CI. It does not establish remote D1 equivalence or production concurrency behaviour. Do not mark remote or production behaviour proven.

If any available test output reveals a concurrency, trigger, rollback or D1 compatibility failure, record it as a blocking finding. Do not weaken or waive the assertion to obtain a green CI result.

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
