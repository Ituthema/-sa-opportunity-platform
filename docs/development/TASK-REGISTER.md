# Shared Development Task Register

- Last reconciled: 2026-11-30.
- Verified target branch at reconciliation assignment: `main@ab1c1e09e317d67266e20a5485f917a523ae16a4`.
- Authority: current GitHub state and merged repository documentation.
- Update this register whenever a task is assigned, changes status, is blocked, enters review or merges.

## Status definitions

| Status | Meaning |
|---|---|
| Proposed | Identified but not yet authorised/assigned for implementation. |
| Assigned | One implementation owner and reviewer are recorded. |
| In progress | The named owner has started work on the assigned branch. |
| Blocked | Work cannot proceed until a named dependency or approval is resolved. |
| Review required | Implementation is submitted; independent review is outstanding. |
| Changes required | Reviewer identified findings that must be addressed. |
| Approved | Independent review and required checks passed; awaiting Owner merge decision. |
| Merged | Verified as merged into the target branch. |
| Merged, review pending | Merged without recorded independent review; a post-merge review and any corrective follow-up remain outstanding. |
| Deferred | Owner/coordinator deliberately postponed the task. |
| Rejected | Owner rejected the proposed task or implementation. |

## Active / proposed tasks

| Task ID | Description | Implementer | Reviewer | Base / branch / PR | Dependencies | Acceptance criteria / evidence | Status |
|---|---|---|---|---|---|---|---|
| STAGE4B-OPTION-E-ADR-RECONCILIATION | Historical documentation amendment for the Owner-selected hardened Option E guard; superseded by the Owner-directed Design G decision on 2026-11-30. Documentation only; four Markdown files. | ChatGPT | Claude | Base `main@118338f2e17bcecddab028f7783fb652de6645e6`; branch `docs/stage4b-option-e-adr-reconciliation`; [PR #28](https://github.com/Ituthema/-sa-opportunity-platform/pull/28), merged as `71059ddf509cad1ba88fac2ca3c9d188095ae710`. | Owner selected Option E on 2026-11-29; later superseded by Design G. PR #24 review identified missing completion-event protections. | Historical Option E records retained for traceability; current ADR-0002 reconciled by COORD-ADR0002-FOLLOWUP / PR #31. PR #28 still has no submitted independent review record. | Merged, superseded; review pending |
| STAGE4B-BOOTSTRAP-DB-GUARD | One-time successful bootstrap-completion audit marker (Design G); does not enforce a sole/first Owner record. | Claude | ChatGPT | Base `main@c7395b189589b299e7650160eccc5bf6d9005b26`; branch `stage-4b/bootstrap-completion-guard`; [PR #30](https://github.com/Ituthema/-sa-opportunity-platform/pull/30), merged as `5c4dfd2a82a21190bd48322c1b5ba35e2abe3fa6`; head `23262033be1e46a9557a10ad42d4098b79f79923`. | Owner's Design G direction (2026-11-30); post-merge review and rowid technical correction. | CI run [#46398016838](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/46398016838) passed. Marker uniqueness/attribution/immutability tests exist. Limitations remain: additional Owner rows are possible; marker may refer to a pre-existing Owner; batch atomicity depends on caller; concurrency evidence is local only; schema operators can alter triggers. The undefined `NEW.rowid` dependency was corrected separately by PR #33 / migration 0004. | Merged; limitations documented |
| COORD-ADR0002-FOLLOWUP | Documentation-only reconciliation of ADR-0002, Issue #25 and the task register for PR #30 review findings 2–7. | ChatGPT | Claude | Base `main@5c4dfd2a82a21190bd48322c1b5ba35e2abe3fa6`; branch `docs/adr0002-findings-2-to-7`; [PR #31](https://github.com/Ituthema/-sa-opportunity-platform/pull/31). | PR #30 merged; Owner-directed Design G supersession; findings 2–7 from independent post-merge review. | Record the narrower Design G guarantee, pre-existing/additional Owner boundary, caller-owned atomic batch, local-only concurrency evidence, schema-operator boundary and unresolved rowid assumption. Documentation only; no SQL, application, test or infrastructure changes. | Merged, review pending |
| STAGE4B-BOOTSTRAP-ROWID-CORRECTION | Remove undefined SQLite BEFORE INSERT NEW.rowid dependency by rebuilding the audit ledger WITHOUT ROWID; preserve Design G marker protections and existing data. | ChatGPT | Claude (independent review when available) | Base `main@72a79977493c3456cb27d05b488c917d6ba0a582`; branch `stage4b/bootstrap-rowid-correction`; Issue [#32](https://github.com/Ituthema/-sa-opportunity-platform/issues/32); [PR #33](https://github.com/Ituthema/-sa-opportunity-platform/pull/33), reviewed head `ef923726440d19bf6e38b421129c2d6e0bc3a7a6`, merged as `ab1c1e09e317d67266e20a5485f917a523ae16a4`. | PR #30 Design G migration; PR #31 documentation follow-up. Migration 0003 retained as history; ordered migration 0004 and exact local D1 regression tests. | CI run [#46458826817](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/46458826817) (run #119) passed: 132/132 tests, zero Astro diagnostics, migration 0004 applied, build succeeded. ChatGPT post-merge review comment [#7286016915](https://github.com/Ituthema/-sa-opportunity-platform/pull/33#issuecomment-7286016915) found no blocking defects; Claude independent review remains pending. Optional strengthening: assert ordinary indexes and `PRAGMA foreign_key_list` in the populated upgrade test. | Merged; Claude review pending |
| STAGE4B-SECURITY-READINESS-REVIEW | Inspect the Stage 4B verifier, admin schema, bootstrap design and security boundaries; record findings without implementation. | ChatGPT | Claude | Base `main@118338f2e17bcecddab028f7783fb652de6645e6`; branch `docs/stage4b-security-readiness-review`; [PR #21](https://github.com/Ituthema/-sa-opportunity-platform/pull/21). | Repository source and design review; no Owner decision required for read-only analysis. | Findings by severity, evidence, impact, recommendations and explicit approval boundaries; no code/SQL/infrastructure changes. | Merged |
| COORD-002-BASELINE-RECONCILIATION | Reconcile coordination documentation with PR #20 merge and current open PR/task states. | ChatGPT | Claude | Base `main@118338f2e17bcecddab028f7783fb652de6645e6`; branch `docs/reconcile-main-after-pr20`; [PR #22](https://github.com/Ituthema/-sa-opportunity-platform/pull/22). | Live GitHub state check; no product or infrastructure dependency. | Four coordination records reconcile PR #20 and the then-current baseline; historical handover SHAs remain preserved for traceability. | Merged |
| STAGE4B-BOOTSTRAP-DECISIONS | Record Owner decisions on exact-subject allowlisting, database guard, audit actor attribution and route shutdown/removal. | ChatGPT | Claude | PR #23 merged as `81ad5cc599266efdbd985795577e903e44177767`; amended by `STAGE4B-OPTION-E-ADR-RECONCILIATION`. | Owner decisions recorded; no implementation authority. | ADR-0002 records the decisions; subsequent Option E amendment is tracked separately. | Merged |
| STAGE4B-ADMIN-APPLICATION-LAYER | Plan the future admin data-access, identity mapping and server-side role enforcement work after bootstrap/design dependencies are resolved. | Unassigned | ChatGPT | Main baseline must be rechecked when assigned. | Bootstrap design decisions; route inventory; Access/runtime feasibility and explicit Owner approvals where required. | A separate task specification exists; server-side deny-by-default authorisation and tests are defined; no premature route or production implementation. | Blocked |
| COORD-POSTMERGE-REVIEW | Obtain and record an independent post-merge review of PR #19 because GitHub has no submitted review record in the endpoint checked. | Unassigned | ChatGPT | PR #19 merged as `bd3919f3ca3e54305f2333ba19410592ce4c7bef`. | Claude reviews the merged PR diff and supplies a written report; ChatGPT reconciles findings. | Actual diff inspected; findings and recommendation documented; any material correction handled in a separate task/PR. | Proposed |
| COORD-POSTMERGE-RECONCILIATION-PR33 | Reconcile task register, assignment ledger and handover evidence after PR #33 merge and ChatGPT's post-merge review. Documentation only. | ChatGPT | Claude (when available) | Branch `docs/coord-postmerge-reconciliation-pr33`; [PR #34](https://github.com/Ituthema/-sa-opportunity-platform/pull/34); base `main@ab1c1e09e317d67266e20a5485f917a523ae16a4`. | PR #33 merged; CI #119 passed; ChatGPT review comment #7286016915 recorded. | Three coordination records reconciled and merged in PR #34 (`934be2a45349d44efb33b76bd395c21d2a45c963`). CI run #122 passed on the preceding PR head; run #124 is validating final PR head `d68d2c95f800036d0ee10916fb69e54cb20af8c3` and was still in progress at this update. | Merged |
| STAGE4B-BOOTSTRAP-ENDPOINT | Separate future specification and implementation of the bootstrap endpoint. No implementation authority is granted by PR #33 or this reconciliation. | Unassigned | Unassigned | No branch or PR. | Requires its own requirements/design specification, explicit implementation owner and reviewer, acceptance criteria, dependency/security review and separate Project Owner approval before implementation. | Proposed only; no endpoint, route, application code, SQL, remote D1, Cloudflare configuration or deployment authorised by this entry. | Proposed |
| STAGE4B-ROWID-UPGRADE-ASSERTIONS | Optional test-strengthening follow-up: assert ordinary index definitions and foreign-key metadata in the populated 0001–0003 to 0004 upgrade-path test. | Unassigned | Unassigned | No branch or PR. | Non-blocking recommendation from ChatGPT's post-merge review comment #7286016915. | Separate approval and task assignment required before test changes; no implementation included in PR #33 reconciliation. | Proposed |

## Recently completed repository work

| Task / PR | Description | Evidence | Status |
|---|---|---|---|
| COORD-001 / PR #19 | Shared ChatGPT–Claude coordination workflow and task documentation. | Merged commit `bd3919f3ca3e54305f2333ba19410592ce4c7bef`; final head `f193935da9472e2559008829633339941bb1ae4a`; CI run #46233531136 succeeded. Independent review is not evidenced in GitHub. | Merged |
| COORD-001 status reconciliation / PR #20 | Updated coordination records after PR #19 merged. | Merged commit `b00ec13ccc8ef23bd91db8526c90130cf3ad3493`; final PR head `146ae8301a0e0e727632cea3564ca2f6c792fb05`; CI run #46234064162 succeeded. | Merged |
| COORD-POSTMERGE-RECONCILIATION-PR33 / PR #34 | Reconciled task register, agent assignment ledger and handover after PR #33. | PR #34 head `d68d2c95f800036d0ee10916fb69e54cb20af8c3`; merge commit `934be2a45349d44efb33b76bd395c21d2a45c963`; CI run #122 succeeded on preceding PR commit; CI run #124 for final PR head was in progress at this update. | Merged |
| PR #16 | Admin identity and audit schema migration. | Merged to `main`; migration `0002_admin_users_and_audit_events.sql`; local-only tests; no remote D1 operation. | Merged |
| PR #17 | First-Owner bootstrap design proposal. | Merged documentation-only design; implementation decisions remain open. | Merged |
| PR #18 | Record Stage 4B Owner approvals and migration status. | Merged to `main`; predecessor of PR #19. | Merged |
| STAGE4B-BOOTSTRAP-ROWID-CORRECTION / PR #33 | Rebuild audit table WITHOUT ROWID and remove undefined rowid dependency. | PR head `ef923726440d19bf6e38b421129c2d6e0bc3a7a6`; merge commit `ab1c1e09e317d67266e20a5485f917a523ae16a4`; CI run #119 succeeded (132/132 tests); ChatGPT post-merge review comment #7286016915 found no blocking defects. Claude review remains pending. | Merged; review follow-up pending |

## Assignment rules

1. Do not create a second task for work already listed here or in an open PR.
2. A task has exactly one implementation owner at a time.
3. Reviewer is not the implementation owner.
4. Reassignments require a register update explaining why and identifying the new owner.
5. Record exact branch and commit SHAs; never use a shortened SHA as the only evidence.
6. A merged PR is not proof that dependent production work is complete.
7. Keep completed tasks for traceability; do not recycle task IDs.
8. Before each new assignment, reconcile this register with GitHub issues, open PRs, branches and the latest target-branch commit.
