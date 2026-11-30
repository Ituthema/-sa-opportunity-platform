# Agent Assignment Ledger

- Last reconciled: 2026-11-30.
- Repository: `Ituthema/-sa-opportunity-platform`.
- Verified target at reconciliation assignment: `main@ab1c1e09e317d67266e20a5485f917a523ae16a4`.
- This ledger supplements, and does not override, the task register or live GitHub state.

## Current assignments

| Task ID | Implementer | Reviewer | Branch / PR | Scope boundary | Status |
|---|---|---|---|---|---|
| STAGE4B-SECURITY-READINESS-REVIEW | ChatGPT | Claude (when available) | `docs/stage4b-security-readiness-review` / [PR #21](https://github.com/Ituthema/-sa-opportunity-platform/pull/21) | Read-only Stage 4B source/schema/security assessment; one new Markdown report only. | Review required |
| COORD-002-BASELINE-RECONCILIATION | ChatGPT | Claude (when available) | `docs/reconcile-main-after-pr20` / [PR #22](https://github.com/Ituthema/-sa-opportunity-platform/pull/22) | Four coordination Markdown files only; no product, SQL, tests, infrastructure or account changes. | Review required |
PR #33 implementation is complete and merged; it is no longer an active implementation assignment. ChatGPT's post-merge review is recorded in PR comment #7286016915. Claude's independent review remains pending when available. PR #34 documentation reconciliation is also merged.

These branches have non-overlapping file scopes. Claude is not required to implement either task; independent review can be completed after its usage is available again.

## Completed assignments

| Task ID | Implementer | Reviewer | Branch / PR | Outcome |
|---|---|---|---|---|
| COORD-POSTMERGE-RECONCILIATION-PR33 | ChatGPT | Claude (when available) | `docs/coord-postmerge-reconciliation-pr33` / [PR #34](https://github.com/Ituthema/-sa-opportunity-platform/pull/34) | PR #34 submitted for independent review; records PR #33 merge commit `ab1c1e09e317d67266e20a5485f917a523ae16a4`, CI run #119 success and ChatGPT post-merge review. |
| STAGE4B-BOOTSTRAP-ROWID-CORRECTION | ChatGPT | Claude (independent review pending) | `stage4b/bootstrap-rowid-correction` / Issue #32 / [PR #33](https://github.com/Ituthema/-sa-opportunity-platform/pull/33) | Merged as `ab1c1e09e317d67266e20a5485f917a523ae16a4`; CI #119 passed (132/132); ChatGPT's post-merge technical findings recorded in comment #7286016915. No blocking defects identified; Claude review remains pending. |
| COORD-001 | ChatGPT | Claude | `docs/ai-agent-coordination` / [PR #19](https://github.com/Ituthema/-sa-opportunity-platform/pull/19) | Merged to `main`. CI passed. GitHub has no submitted Claude review record; independent review remains unverified and is tracked separately. |
| COORD-001 status reconciliation | ChatGPT | Claude | `docs/reconcile-agent-coordination-status` / [PR #20](https://github.com/Ituthema/-sa-opportunity-platform/pull/20) | Merged to `main`; CI run #46234064162 succeeded. |
| COORD-POSTMERGE-RECONCILIATION-PR33 | ChatGPT | Claude (when available) | `docs/coord-postmerge-reconciliation-pr33` / [PR #34](https://github.com/Ituthema/-sa-opportunity-platform/pull/34) | Merged as `934be2a45349d44efb33b76bd395c21d2a45c963`; PR head `d68d2c95f800036d0ee10916fb69e54cb20af8c3`; CI #122 passed on preceding commit and #124 was pending for final head at this update. |

## Proposed / unassigned work

| Task ID | Current position | Why no implementer is assigned |
|---|---|---|
| STAGE4B-BOOTSTRAP-DECISIONS | Proposed | Owner decisions in the merged bootstrap design remain open. The Stage 4B security readiness review is available in PR #21; implementation remains unauthorised. |
| STAGE4B-ADMIN-APPLICATION-LAYER | Blocked | Depends on bootstrap/design decisions, route inventory and security/runtime feasibility gates. |
| COORD-POSTMERGE-REVIEW | Proposed | Claude's post-merge independent review of PR #19 must be requested and returned before the task can be marked reviewed. |
| STAGE4B-BOOTSTRAP-ENDPOINT | Proposed / unassigned | Separate future work; requires its own specification, implementation owner, reviewer, acceptance criteria, dependency/security review and explicit Project Owner approval. No endpoint implementation is authorised by PR #33. |
| STAGE4B-ROWID-UPGRADE-ASSERTIONS | Proposed / unassigned | Optional, non-blocking test strengthening from PR #33 post-merge review: assert ordinary index definitions and `PRAGMA foreign_key_list` in populated migration-upgrade test. Separate assignment and approval required. |

## Ownership protocol

- Neither ChatGPT nor Claude has a permanent exclusive implementation or coordination role.
- Assign one implementation owner per task according to capability, access, tools, availability, usage capacity and task requirements; the other agent may independently review where appropriate.
- Either agent may coordinate, research, specify, implement, test, document or review when explicitly assigned; the Project Owner may override allocation.
- Do not create overlapping implementation changes. Record every ownership transfer and exact task state before takeover.
- The implementer works on a task-specific branch and reports exact commits, files and test results.
- The reviewer inspects the actual diff and evidence.
- The repository owner approves merges and all separately gated external operations.

## Collision check before starting

The coordinator must check the live open PR list, issue/task records, branch heads and changed-file lists. If two tasks would edit the same file or migration chain, sequence them or explicitly split the scope before work begins. Do not use a shared mutable Codespace session for concurrent agents.
