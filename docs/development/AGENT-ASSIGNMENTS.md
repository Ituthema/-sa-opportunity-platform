# Agent Assignment Ledger

- Last reconciled: 2026-11-30.
- Repository: `Ituthema/-sa-opportunity-platform`.
- Verified target at assignment: `main@72a79977493c3456cb27d05b488c917d6ba0a582`.
- This ledger supplements, and does not override, the task register or live GitHub state.

## Current assignments

| Task ID | Implementer | Reviewer | Branch / PR | Scope boundary | Status |
|---|---|---|---|---|---|
| STAGE4B-SECURITY-READINESS-REVIEW | ChatGPT | Claude (when available) | `docs/stage4b-security-readiness-review` / [PR #21](https://github.com/Ituthema/-sa-opportunity-platform/pull/21) | Read-only Stage 4B source/schema/security assessment; one new Markdown report only. | Review required |
| COORD-002-BASELINE-RECONCILIATION | ChatGPT | Claude (when available) | `docs/reconcile-main-after-pr20` / [PR #22](https://github.com/Ituthema/-sa-opportunity-platform/pull/22) | Four coordination Markdown files only; no product, SQL, tests, infrastructure or account changes. | Review required |
| STAGE4B-BOOTSTRAP-ROWID-CORRECTION | ChatGPT | Claude | `stage4b/bootstrap-rowid-correction` / Issue [#32](https://github.com/Ituthema/-sa-opportunity-platform/issues/32); [PR #33](https://github.com/Ituthema/-sa-opportunity-platform/pull/33), head `075021e769340822942ff09821c7b2d08037c73b` | Migration 0004 and bootstrap guard regression tests, plus task coordination records; local-only D1. No remote D1, Access config, secrets, deployment, billing or paid services. | In progress |

These branches have non-overlapping file scopes. Claude is not required to implement either task; independent review can be completed after its usage is available again.

## Completed assignments

| Task ID | Implementer | Reviewer | Branch / PR | Outcome |
|---|---|---|---|---|
| COORD-001 | ChatGPT | Claude | `docs/ai-agent-coordination` / [PR #19](https://github.com/Ituthema/-sa-opportunity-platform/pull/19) | Merged to `main`. CI passed. GitHub has no submitted Claude review record; independent review remains unverified and is tracked separately. |
| COORD-001 status reconciliation | ChatGPT | Claude | `docs/reconcile-agent-coordination-status` / [PR #20](https://github.com/Ituthema/-sa-opportunity-platform/pull/20) | Merged to `main`; CI run #46234064162 succeeded. |

## Proposed / unassigned work

| Task ID | Current position | Why no implementer is assigned |
|---|---|---|
| STAGE4B-BOOTSTRAP-DECISIONS | Proposed | Owner decisions in the merged bootstrap design remain open. The Stage 4B security readiness review is available in PR #21; implementation remains unauthorised. |
| STAGE4B-ADMIN-APPLICATION-LAYER | Blocked | Depends on bootstrap/design decisions, route inventory and security/runtime feasibility gates. |
| COORD-POSTMERGE-REVIEW | Proposed | Claude's post-merge independent review of PR #19 must be requested and returned before the task can be marked reviewed. |

## Ownership protocol

- Claude is the default implementation engineer for application features and assigned code changes.
- ChatGPT coordinates scope, checks duplication, prepares specifications and independently reviews Claude's work.
- Either agent may be assigned implementation ownership explicitly for a specific task; the other agent must not create a competing implementation.
- The implementer works on a task-specific branch and reports exact commits, files and test results.
- The reviewer inspects the actual diff and evidence.
- The repository owner approves merges and all separately gated external operations.

## Collision check before starting

The coordinator must check the live open PR list, issue/task records, branch heads and changed-file lists. If two tasks would edit the same file or migration chain, sequence them or explicitly split the scope before work begins. Do not use a shared mutable Codespace session for concurrent agents.
