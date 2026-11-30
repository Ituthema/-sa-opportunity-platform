# Agent Assignment Ledger

- Last reconciled: 2026-11-30.
- Repository: `Ituthema/-sa-opportunity-platform`.
- Verified target at post-merge review follow-up assignment: `main@4dce52169533a1e6876a46ddab0c464b11903a25`.
- This ledger supplements, and does not override, the task register or live GitHub state.

## Current assignments

| Task ID | Implementer | Reviewer | Branch / PR | Scope boundary | Status |
|---|---|---|---|---|---|
| COORD-STAGE4B-BOOTSTRAP-SPEC-POSTMERGE-FOLLOWUP | ChatGPT | Claude (independent corrective security review) | `docs/stage4b-bootstrap-spec-review-followup` / [PR #38](https://github.com/Ituthema/-sa-opportunity-platform/pull/38), opening head `76b290deb960529b755ec068c65bc66b93d6c9b0` | Documentation only: endpoint specification, ADR-0002, historical feasibility/roadmap, email-claim design language, task register, assignment ledger and handover. No code, routes, SQL, migrations, tests, D1, Access config/secrets or deployment. | Review required |

PR #36 merged as `2c6e9154cb32da901c17943e9ce1e4a88a87638d`; CI #131 passed on its exact final head. PR #37 merged as `4dce52169533a1e6876a46ddab0c464b11903a25` from final head `f7549bc3e1da8d3c5ed33d9862d7985366750803`. CI run #141 (`46477927812`) completed successfully on that exact PR #37 head. The GitHub review and review-comment endpoints returned empty arrays; no pre-merge independent review was recorded. Claude supplied a post-merge review report in the conversation; it identified P-1 to P-4 and F1 to F11. The merge is not Project Owner acceptance of the specification. PR #37's specification now requires corrective follow-up. PR #33's migration implementation is merged; ChatGPT's post-merge review is recorded in comment #7286016915; Claude's separate review remains unrecorded.

Exactly one implementation owner is assigned to the post-merge documentation follow-up: ChatGPT. Claude is the independent corrective reviewer and must not implement this follow-up. The endpoint implementation owner remains unassigned until the revised specification is independently reviewed and accepted by the Project Owner.

## Completed assignments

| Task ID | Implementer | Reviewer | Branch / PR | Outcome |
|---|---|---|---|---|
| STAGE4B-BOOTSTRAP-ENDPOINT-SPEC | ChatGPT | Claude (post-merge independent review supplied in conversation; no GitHub review submission) | `docs/stage4b-bootstrap-endpoint-spec` / [PR #37](https://github.com/Ituthema/-sa-opportunity-platform/pull/37) | Merged as `4dce52169533a1e6876a46ddab0c464b11903a25` from head `f7549bc3e1da8d3c5ed33d9862d7985366750803`; CI #141 passed on exact head. Claude's post-merge review P-1 to P-4 and F1 to F11 is recorded in the follow-up handover. Specification acceptance remains pending; corrective PR #38 is in progress. |
| STAGE4B-BOOTSTRAP-ROWID-CORRECTION | ChatGPT | Claude (independent review pending) | `stage4b/bootstrap-rowid-correction` / Issue #32 / [PR #33](https://github.com/Ituthema/-sa-opportunity-platform/pull/33) | Merged as `ab1c1e09e317d67266e20a5485f917a523ae16a4`; CI #119 passed (132/132); ChatGPT's post-merge technical findings recorded in comment #7286016915. No blocking defects identified; Claude review remains pending. |
| COORD-001 | ChatGPT | Claude | `docs/ai-agent-coordination` / [PR #19](https://github.com/Ituthema/-sa-opportunity-platform/pull/19) | Merged to `main`. CI passed. GitHub has no submitted Claude review record; independent review remains unverified and is tracked separately. |
| COORD-001 status reconciliation | ChatGPT | Claude | `docs/reconcile-agent-coordination-status` / [PR #20](https://github.com/Ituthema/-sa-opportunity-platform/pull/20) | Merged to `main`; CI run #46234064162 succeeded. |
| COORD-POSTMERGE-RECONCILIATION-PR33 | ChatGPT | Claude (when available) | `docs/coord-postmerge-reconciliation-pr33` / [PR #34](https://github.com/Ituthema/-sa-opportunity-platform/pull/34) | PR #34 merged as `934be2a45349d44efb33b76bd395c21d2a45c963`; CI #122 and #124 passed, with #124 on final head `d68d2c95f800036d0ee10916fb69e54cb20af8c3`. PR #35 follow-up merged as `b9dcdf5c7fc93caa1332a65c4fde292f1b4936d8`; CI #126 passed on exact head `9ccb8f99cc21cf1a6a289ed8a39431eada82e94a`. No Claude review submission recorded for PR #35. |

## Proposed / unassigned work

| Task ID | Current position | Why no implementer is assigned |
|---|---|---|
| STAGE4B-BOOTSTRAP-DECISIONS | Proposed | The main mechanism and audit-actor decisions are recorded; remaining Project Owner decisions include token-age policy and acceptance of a separate audited Owner-recovery design. No endpoint implementation is authorised. |
| STAGE4B-ADMIN-APPLICATION-LAYER | Blocked | Depends on bootstrap/design decisions, route inventory and security/runtime feasibility gates. |
| COORD-POSTMERGE-REVIEW | Proposed | Claude's post-merge independent review of PR #19 must be requested and returned before the task can be marked reviewed. |
| STAGE4B-BOOTSTRAP-ENDPOINT-SPEC | Changes required / merged | PR #37 merged without a GitHub review submission. Claude's post-merge report identified changes required; the corrective documentation task is active and Project Owner acceptance remains outstanding. |
| STAGE4B-BOOTSTRAP-ENDPOINT | Blocked / unassigned | Wait for corrective PR #38, Claude's independent review of the revised specification, Project Owner acceptance and the explicit token-age decision. Live bootstrap additionally requires approved recovery, Access staging proof and Free-plan CPU evidence. No endpoint implementation or live bootstrap is authorised. |
| STAGE4B-OWNER-RECOVERY-DESIGN | Proposed / unassigned | A separately approved and independently reviewed audited Owner-recovery design is a prerequisite for live bootstrap; no recovery mechanism is selected or authorised yet. Project Owner must approve a separate scope before design work begins. |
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
