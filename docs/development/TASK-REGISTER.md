# Shared Development Task Register

- Last reconciled: 2026-11-29.
- Verified target branch: `main@118338f2e17bcecddab028f7783fb652de6645e6`.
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
| Deferred | Owner/coordinator deliberately postponed the task. |
| Rejected | Owner rejected the proposed task or implementation. |

## Active / proposed tasks

| STAGE4B-OPTION-E-ADR-RECONCILIATION | Amend ADR-0002 to record the Owner-selected hardened Option E guard, reconcile the Stage 4B roadmap and update the Issue #25 prerequisite specification. Documentation only: `docs/adr/0002-first-owner-bootstrap-decisions.md`, `docs/ROADMAP.md`, `docs/development/TASK-REGISTER.md`. | ChatGPT | Claude | Base `main@118338f2e17bcecddab028f7783fb652de6645e6`; branch `docs/stage4b-option-e-adr-reconciliation` at `83b7e962927938b7f78ae69432a145328690e680`; [PR #28](https://github.com/Ituthema/-sa-opportunity-platform/pull/28). | Owner selected Option E on 2026-11-29; PR #24 review identified missing completion-event protections. | ADR defines separate singleton guard, atomic Owner/guard/event batch, completion-event insert/UPDATE/DELETE/REPLACE protection, denied-attempt handling and exact local-D1 acceptance tests; roadmap and issue #25 aligned; no SQL/application/remote changes. | Review required |
| Task ID | Description | Implementer | Reviewer | Base / branch / PR | Dependencies | Acceptance criteria / evidence | Status |
|---|---|---|---|---|---|---|---|
| STAGE4B-SECURITY-READINESS-REVIEW | Inspect the Stage 4B verifier, admin schema, bootstrap design and security boundaries; record findings without implementation. | ChatGPT | Claude (when available) | Base `main@b00ec13ccc8ef23bd91db8526c90130cf3ad3493`; branch `docs/stage4b-security-readiness-review`; [PR #21](https://github.com/Ituthema/-sa-opportunity-platform/pull/21). | Repository source and design review; no Owner decision required for read-only analysis. | Findings by severity, evidence, impact, recommendations and explicit approval boundaries; no code/SQL/infrastructure changes. | Review required |
| COORD-002-BASELINE-RECONCILIATION | Reconcile coordination documentation with PR #20 merge and current open PR/task states. | ChatGPT | Claude (when available) | Base `main@b00ec13ccc8ef23bd91db8526c90130cf3ad3493`; branch `docs/reconcile-main-after-pr20`; [PR #22](https://github.com/Ituthema/-sa-opportunity-platform/pull/22). | Live GitHub state check; no product or infrastructure dependency. | All four coordination records identify the correct main SHA, PR #20 merge/CI evidence, PR #21 review task and current Stage 4B status; the active baseline fields identify PR #20's merge; historical handover SHAs remain preserved for traceability. | Review required |
| STAGE4B-BOOTSTRAP-DECISIONS | Review and decide the remaining first-Owner bootstrap design choices before implementation is specified. | Unassigned | ChatGPT (technical review) | Current baseline `main@b00ec13ccc8ef23bd91db8526c90130cf3ad3493`; design: `docs/STAGE_4B_FIRST_OWNER_BOOTSTRAP_DESIGN.md`; readiness report: PR #21. | Owner decisions on temporary Access-protected exact-subject allowlisting, database one-time guard, audit actor attribution and route shutdown/removal. | Decisions are explicitly recorded in a reviewed ADR/design update; no implementation begins before decisions and required approval gates are satisfied. | Proposed |
| STAGE4B-ADMIN-APPLICATION-LAYER | Plan the future admin data-access, identity mapping and server-side role enforcement work after bootstrap/design dependencies are resolved. | Unassigned | ChatGPT | Main baseline must be rechecked when assigned. | Bootstrap design decisions; route inventory; Access/runtime feasibility and explicit Owner approvals where required. | A separate task specification exists; server-side deny-by-default authorisation and tests are defined; no premature route or production implementation. | Blocked |
| COORD-POSTMERGE-REVIEW | Obtain and record an independent post-merge review of PR #19 because GitHub has no submitted review record in the endpoint checked. | Unassigned | ChatGPT | PR #19 merged as `bd3919f3ca3e54305f2333ba19410592ce4c7bef`. | Claude reviews the merged PR diff and supplies a written report; ChatGPT reconciles findings. | Actual diff inspected; findings and recommendation documented; any material correction handled in a separate task/PR. | Proposed |

## Recently completed repository work

| Task / PR | Description | Evidence | Status |
|---|---|---|---|
| COORD-001 / PR #19 | Shared ChatGPT–Claude coordination workflow and task documentation. | Merged commit `bd3919f3ca3e54305f2333ba19410592ce4c7bef`; final head `f193935da9472e2559008829633339941bb1ae4a`; CI run #46233531136 succeeded. Independent review is not evidenced in GitHub. | Merged |
| COORD-001 status reconciliation / PR #20 | Updated coordination records after PR #19 merged. | Merged commit `b00ec13ccc8ef23bd91db8526c90130cf3ad3493`; final PR head `146ae8301a0e0e727632cea3564ca2f6c792fb05`; CI run #46234064162 succeeded. | Merged |
| PR #16 | Admin identity and audit schema migration. | Merged to `main`; migration `0002_admin_users_and_audit_events.sql`; local-only tests; no remote D1 operation. | Merged |
| PR #17 | First-Owner bootstrap design proposal. | Merged documentation-only design; implementation decisions remain open. | Merged |
| PR #18 | Record Stage 4B Owner approvals and migration status. | Merged to `main`; predecessor of PR #19. | Merged |

## Assignment rules

1. Do not create a second task for work already listed here or in an open PR.
2. A task has exactly one implementation owner at a time.
3. Reviewer is not the implementation owner.
4. Reassignments require a register update explaining why and identifying the new owner.
5. Record exact branch and commit SHAs; never use a shortened SHA as the only evidence.
6. A merged PR is not proof that dependent production work is complete.
7. Keep completed tasks for traceability; do not recycle task IDs.
8. Before each new assignment, reconcile this register with GitHub issues, open PRs, branches and the latest target-branch commit.
