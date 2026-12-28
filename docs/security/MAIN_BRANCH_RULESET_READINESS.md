# Main-branch ruleset readiness report

- **Task:** MAIN-BRANCH-RULESET-READINESS (Issue #68)
- **Implementation owner:** ChatGPT
- **Independent reviewer:** Gemini.ai, assigned by the Project Owner for the current correction round; Claude's prior reviews remain historical review evidence. Claude's GitHub connector access is read-only and does not permit direct repository writes or direct GitHub comment/review posting. ChatGPT may relay Claude-authored review content with attribution and duplicate checking. Underlying GitHub account roles must be distinguished from the connector's effective token scope.
- **Audit baseline:** `main@167ac64f27548c51baf86f8dad1d2107be0c7963`
- **Working branch:** `security/main-ruleset-readiness`
- **Status:** Changes required. Claude returned REQUEST CHANGES on `9ea721b301c9040f2b4f48a738f1e037d2b83c34` (session identity `alice1thema`; [comment #8151494811](https://github.com/Ituthema/-sa-opportunity-platform/pull/109#issuecomment-8151494811)) and subsequently on `31cd9321bd13aa6696b6f3920d6c12ee3a57509a` (session identity `Ituthema`; [comment #8151857865](https://github.com/Ituthema/-sa-opportunity-platform/pull/109#issuecomment-8151857865)). Gemini supplied a read-only REQUEST CHANGES report on then-current head `053e70af9181fadd29e254c696a47de1505fc32c`; PR CI run #692 passed on that historical head. Gemini's subsequent read-only independent review of exact head `94166f83f81f5dbcd54941763fb94494e66dd696` also returned REQUEST CHANGES, identifying the Claude connector access-policy contradiction and stale `current head` labels. Both reports were supplied to the Project Owner and have not been posted as GitHub reviews/comments. Exact-head PR CI runs #699 and #700 passed on `94166f83`; the earlier bootstrap concurrency failure remains a reliability follow-up because the test itself was unchanged. The live PR #109 page is authoritative for current head, reviews and CI; volatile check status is intentionally not duplicated here.
- **Live changes:** None. No ruleset, branch protection setting, collaborator permission or production setting was changed.

## 1. Verified current state

The GitHub repository rulesets API returned one active repository ruleset:

| Field | Observed value |
|---|---|
| Name / ID | `Protect main` / `29433203` |
| Target | Branch `refs/heads/main` |
| Enforcement | Active |
| Bypass actors | None |
| Deletion protection | Enabled |
| Force-push protection | Enabled (`non_fast_forward`) |
| Pull request requirement | Enabled |
| Required approving reviews | 0 |
| Required status checks | `Build, test and validate local D1 migrations` |
| Strict/up-to-date checks | Disabled |
| Allowed merge methods | merge, squash, rebase |
| Current user's ruleset bypass state | `never` |

The ruleset API response is the authoritative evidence for the active ruleset above. The legacy branch-protection endpoint was not independently available through the connected GitHub interface; this report therefore does not claim that no separate legacy branch-protection rule exists.

The Project Owner account `Ituthema` is repository admin, numeric GitHub user ID `94208070`. A live repository permission check on 2026-12-28 returned the account-specific permissions shown below (including `admin` for the Project Owner account). The table distinguishes connector authorisation from the identity reported in a particular Claude review session:

| GitHub account | Numeric ID | Repository permission | Identity/control evidence |
|---|---:|---|---|
| `Ituthema` | `94208070` | admin | Project Owner account; repository `admin` permission was verified in the earlier repository-permission check. The Project Owner authorised Claude to use this connector on 2026-12-28. Claude reported this identity in its review of `31cd9321bd13aa6696b6f3920d6c12ee3a57509a` (PR comment #8151857865). |
| `itumelengthema24-alt` | `364972666` | write | Previously reported by Claude as a connector identity; repository permission was reported as independently checked in the earlier permission review. |
| `alice1thema` | `290375397` | write (earlier check; current connector permission not established by 403) | Claude reported this identity in its review of `9ea721b301c9040f2b4f48a738f1e037d2b83c34` (PR comment #8151494811). Its attempted PR comment returned HTTP 403 `Resource not accessible by integration`; this failure does not establish the account's repository permission. |
| `itumelengthema90-collab` | `290453325` | write | Collaborator account; included in the Owner-stated single-controller group. No claim that this was the connector identity in the current review session. |

**Project Owner confirmation and connector authorisation (2026-12-28):** the Project Owner expressly authorises Claude to use the GitHub connectors for `itumelengthema24-alt` (`364972666`), `alice1thema` (`290375397`) and the Project Owner account `Ituthema` (`94208070`). The review-session evidence is distinct: Claude reported `alice1thema` on `9ea721b301c9040f2b4f48a738f1e037d2b83c34` (#8151494811), then reported `Ituthema` on `31cd9321bd13aa6696b6f3920d6c12ee3a57509a` (#8151857865); earlier reports identified `itumelengthema24-alt`. The `alice1thema` comment attempt returned HTTP 403; do not infer repository permission from that response. The Owner-stated controller relationship is that one other person controls the three collaborator accounts `itumelengthema24-alt`, `alice1thema` and `itumelengthema90-collab`; count them as one human for review independence, not three. The Project Owner directs Claude. Therefore a Claude-authored approval or review submitted through any of these connector identities—including `Ituthema`—is not an independent human approval. Connector authorisation does not itself change GitHub permissions. The `Ituthema` account is nevertheless the sole bypass actor in the proposed review-gate ruleset; it is both the Project Owner account and an Owner-authorised Claude connector.

## 2. Workflow and check evidence

The current `.github/workflows/ci.yml` runs on every `pull_request` and on pushes to `main`, `phase-1/**` and `security/**`. It defines two jobs:

1. `Build, test and validate local D1 migrations`
2. `Audit the complete locked npm dependency tree`

Both checks succeeded on the current main baseline in CI run [#615](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/52284809162), head `167ac64f27548c51baf86f8dad1d2107be0c7963`.

The check names above are the exact job names from the workflow and observed run evidence. The npm audit job is currently not required by the active `Protect main` ruleset.

**Open compatibility finding:** PR [#108](https://github.com/Ituthema/-sa-opportunity-platform/pull/108), head `5bc01aeba73f641705d4b303b0ee0b322de2ca15`, has CI run [#621](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/52285057676). The D1 validation job fails at `Verify npm ci rejects a manifest-lockfile mismatch`, while the npm audit job succeeds. The workflow currently hardcodes `astro = 7.5.2` in its mismatch fixture; PR #108 updates the locked Astro version to 7.5.2, so the fixture no longer guarantees a mismatch. This is a test-fixture defect to resolve in the existing PR/task ownership flow, not a reason to weaken or omit the D1 check. Do not edit PR #108 as part of this task.

## 3. Proposed design

Use two branch rulesets targeting only `refs/heads/main`:

### A. Core integrity ruleset — no bypass actors

File: `protect-main-core.json`

- Require pull requests; do not require a review count in this ruleset.
- Require both exact CI checks: D1 validation and full locked dependency audit.
- Keep strict/up-to-date checks disabled to preserve the current repository workflow until the Owner separately chooses to require up-to-date branches.
- Block branch deletion and force pushes.
- Preserve merge, squash and rebase methods.
- Have an empty bypass list.

### B. Independent review approval gate — verified Project Owner PR-only bypass

File: `protect-main-review-approval.json`

- Require at least one approving review.
- Dismiss stale approvals when new commits are pushed.
- Require approval of the latest push and resolution of review threads.
- Preserve the existing merge methods.
- Include only the verified Project Owner GitHub user ID `94208070` as a `User` actor with `pull_request` bypass mode.
- Add other human collaborator identities only after the Project Owner explicitly designates them and their GitHub account IDs and repository permissions are verified.
- Do not add Claude, Gemini.ai or other AI connector identities as bypass actors merely because they are assigned reviewers. **Claude's GitHub connector access is read-only**, so Claude cannot directly exercise repository write/admin operations or post GitHub comments/reviews through that connector. A GitHub account's `write`/`admin` role is a separate account-level fact and must not be conflated with Claude's effective connector token scope. ChatGPT may relay Claude-authored reviews with attribution and a duplicate check. Other AI agents may use only their own connected capabilities as authorised by the Project Owner. Account control, connector mapping and effective token scope must be confirmed before treating any account as an independent human approver.

### Why the rules are split

GitHub documents that multiple rulesets can target the same branch and their rules are aggregated; where the same rule differs, the most restrictive version applies. A bypass actor is configured on a particular ruleset. The intended design is therefore to keep PR enforcement, required checks, deletion protection and force-push protection in a no-bypass ruleset, while placing the review-count requirement in a separate ruleset with PR-only bypass. An authorised bypass of the review gate must not be treated as a bypass of the core ruleset.

This layered interaction must be confirmed during a controlled pre-activation review of the imported rulesets. No live test or activation is claimed here. The Project Owner must approve the final JSON and application plan separately.

**Account-level bypass limitation:** the `pull_request` bypass applies to the GitHub account `Ituthema`, not uniquely to the human Project Owner. Any person or connector using that account's credentials/session could exercise the bypass. The proposed mode bypasses every rule in this review-gate ruleset—not only the one-approval count—including stale-approval dismissal, latest-push approval and review-thread resolution. It does not bypass the separate core ruleset. Require a recorded, explicit Project Owner instruction for each use of this bypass. A relayed Claude/Gemini review comment is not a GitHub `APPROVED` review and must not be counted as the required independent approval.

## 4. Compatibility and validation

- Both files use the documented repository ruleset import/API shape: `name`, `target`, `enforcement`, `bypass_actors`, `conditions` and `rules`.
- Both target only `refs/heads/main`.
- The core ruleset has no bypass actors.
- The review gate uses the documented `User` actor type, verified numeric user ID, and branch-only `pull_request` bypass mode.
- Both ruleset objects were parsed as JSON and passed local structural assertions for target, enforcement, rule types and actor types during generation.
- The two required status checks now pin GitHub Actions integration ID `15368` (verified from the check-run app metadata on the reviewed PR head). This prevents a same-named status check from another integration from satisfying the requirement.
- This is structural validation against the documented API shape, not a live GitHub import/API acceptance test. GitHub's create/import operation has not been called because applying rules is outside this task's approval boundary.
- No paid GitHub feature is required for branch rulesets on a public repository; no Codespaces or local PC requirement is introduced.

## 5. Rollback plan

**Safe application order (only after separate Owner approval):**

1. Export the complete existing ruleset `29433203` to a durable backup and record its exact JSON, current enforcement state and API response. Do not modify it.
2. Before creating or activating either proposed ruleset on `main`, create a disposable `ruleset-test/*` branch and temporary test rulesets that duplicate the proposed core-integrity and review-gate logic but target only that disposable branch.
3. Exercise a normal PR path and a controlled bypass-path test on the disposable branch. Verify that bypassing the review gate does not bypass core CI, PR, deletion or force-push protections. Record evidence, then remove the temporary test rulesets and branch. Never exercise bypass by weakening protections on `main`.
4. Only after the disposable-branch tests pass, create **Protect main - core integrity** while the existing `Protect main` ruleset remains active.
5. Create **Protect main - independent review approval gate** while the existing `Protect main` ruleset and new core ruleset remain active.
6. Fetch all three live rulesets again. Verify targets, enforcement, bypass actor IDs/modes, required check contexts and integration IDs. Confirm the effective aggregated rules for `main`.
7. Only after both new rulesets are verified and the Owner accepts the evidence, disable the old `Protect main` ruleset. Keep its exported JSON and record the old ruleset ID/state. Do not delete the old ruleset until a further explicit Owner decision.
8. Record the operator, timestamp, ruleset IDs, before/after exports and verification evidence in Issue #68.

**Rollback order:**

1. Re-enable the exported prior `Protect main` ruleset (or restore its exact configuration if it was modified).
2. Fetch the live ruleset and verify that the old PR requirement, D1 required check, deletion protection and force-push protection are active.
3. Only after that verification, disable the new review-approval gate if necessary.
4. Only after the old ruleset is verified and active, disable the new core-integrity ruleset if necessary.
5. Recheck the effective rules for `main` and verify a normal PR path. Record the reason, operator, timestamp, resulting ruleset IDs and evidence in Issue #68.

Never disable the new core ruleset before the old protection is restored and verified. Never delete the backup ruleset or its export as part of an emergency rollback.

## 6. Residual risks and outstanding gates

- **Workflow self-modification:** the CI workflow is evaluated from the PR revision. A PR could change or hollow out a job while retaining its check name. Mitigations to assess before activation include CODEOWNERS/review protection for `.github/workflows/**`, a trusted reusable workflow or other controls that protect the workflow definition itself. Required check names and integration ID alone do not prove that the intended commands ran unchanged.
- **Administrator control:** repository administrators can edit or disable rulesets. Rulesets do not defend against an authorised administrator deliberately changing repository policy. Monitor ruleset changes and retain exports/audit evidence.
- **Connector/account control and bypass (Owner-stated, with account permissions recorded in §1):** the Project Owner authorises Claude to use `itumelengthema24-alt` (`364972666`), `alice1thema` (`290375397`) and `Ituthema` (`94208070`) connectors as of 2026-12-28. Claude reported `alice1thema` on review head `9ea721b301c9040f2b4f48a738f1e037d2b83c34` (#8151494811) and `Ituthema` on review head `31cd9321bd13aa6696b6f3920d6c12ee3a57509a` (#8151857865). The `alice1thema` comment attempt returned HTTP 403, which does not establish repository permission or alter the Owner-confirmed read-only scope of Claude's connector. The `Ituthema` account is the Project Owner's authorised Claude connector identity at the account level; the account has repository `admin` permission, while Claude's connector token is read-only. The account is the sole bypass actor (`User` ID `94208070`, `pull_request` mode) in `protect-main-review-approval.json`. This is an account-level bypass, not a human-specific capability: a person or connector using the `Ituthema` account/session can exercise it, subject to GitHub's effective rules. Although `protect-main-core.json` has an empty bypass list, the `Ituthema` administrator account can still edit or disable that ruleset; the no-bypass configuration does not constrain repository administrators. One other person controls the three collaborator accounts `itumelengthema24-alt`, `alice1thema` and `itumelengthema90-collab`; count them as one human. The Project Owner directs Claude, so Claude's approvals through any authorised connector, including `Ituthema`, are not independent human approvals. A relayed AI review remains distinct from a GitHub approval.
- **Independent approval:** a relayed AI review comment is not a GitHub approval. A GitHub approval from an account controlled by the implementer or the same AI reviewer is not independent, even if GitHub technically counts it.
- **Claude independent review history:** the consolidated review on superseded head `dc9e89ba1f63a0ba06325cc4f0a652548dcc9792` was relayed at [PR comment #8150545411](https://github.com/Ituthema/-sa-opportunity-platform/pull/109#issuecomment-8150545411). Claude returned REQUEST CHANGES on `9ea721b301c9040f2b4f48a738f1e037d2b83c34` (session identity `alice1thema`; [comment #8151494811](https://github.com/Ituthema/-sa-opportunity-platform/pull/109#issuecomment-8151494811)) and on `31cd9321bd13aa6696b6f3920d6c12ee3a57509a` (session identity `Ituthema`; [comment #8151857865](https://github.com/Ituthema/-sa-opportunity-platform/pull/109#issuecomment-8151857865)). The latter review recorded R-4, R-3 and N-C as resolved at that head; its remaining blockers were the actual Ituthema bypass/admin risk, stale PR #87 wording and the failed required CI run. **Gemini read-only report (Project Owner supplied; not posted to GitHub):** REQUEST CHANGES on then-current head `053e70af9181fadd29e254c696a47de1505fc32c`, citing inconsistent `Ituthema`/`alice1thema` session labels, stale readiness/PR review history and task-register/assignment drift. PR CI run #692 passed on that historical head. Gemini's subsequent independent review of exact head `94166f83f81f5dbcd54941763fb94494e66dd696` also returned REQUEST CHANGES (report supplied by the Project Owner; not posted to GitHub), identifying the Claude connector access-policy contradiction and stale `current head` labels. Both reports are attributed to Gemini; the review-session identities in the Claude relays are self-reported within comments posted by `Ituthema`, not independently authenticated connector audit logs. Exact-head PR CI runs #699 and #700 passed on `94166f83`; the failed bootstrap concurrency test on `31cd9321` was not changed or rerun as the same run, although subsequent runs #681–#692 succeeded. The reliability concern remains non-blocking follow-up, not a demonstrated code fix. R-3's independence clarification and N-C's test-order correction were resolved at the `31cd9321` review head.
- PR #108 remains a separate open dependency issue; consult its live PR page for current state before any related action.
- Run and record the disposable-branch layered-bypass test before creating or activating the proposed rulesets on `main`.
- Obtain separate explicit Project Owner approval before importing, enabling, editing or deleting any live ruleset.

## 7. References

- [GitHub REST API: repository rulesets](https://docs.github.com/en/rest/repos/rules?apiVersion=2026-03-10)
- [GitHub Docs: about rulesets and rule layering](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
- [GitHub Docs: creating rulesets and PR-only bypass](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)

- **Live CI/review status:** consult [PR #109](https://github.com/Ituthema/-sa-opportunity-platform/pull/109) for the current head, check runs and formal GitHub review state. These volatile values are intentionally not duplicated in this committed report.
