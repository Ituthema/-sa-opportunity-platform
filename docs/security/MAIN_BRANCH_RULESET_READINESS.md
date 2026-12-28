# Main-branch ruleset readiness report

- **Task:** MAIN-BRANCH-RULESET-READINESS (Issue #68)
- **Implementation owner:** ChatGPT
- **Independent reviewer:** Claude; Gemini.ai or another AI agent may be assigned an additional independent review by the Project Owner. No account or AI agent is restricted to read-only operation by project policy.
- **Audit baseline:** `main@167ac64f27548c51baf86f8dad1d2107be0c7963`
- **Working branch:** `security/main-ruleset-readiness`
- **Status:** Review required after corrective documentation revision. Claude's consolidated REQUEST CHANGES applied to superseded head `dc9e89ba1f63a0ba06325cc4f0a652548dcc9792`; the attributed relay is [PR comment #8150545411](https://github.com/Ituthema/-sa-opportunity-platform/pull/109#issuecomment-8150545411). R-1/R-2 and R-3/N-A/N-B have been reconciled in the subsequent revision. The live PR #109 page is authoritative for current head and exact-head CI; earlier runs on superseded commits must not be carried forward. Fresh exact-head CI and independent review are required.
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

The Project Owner account `Ituthema` is repository admin, numeric GitHub user ID `94208070`. A live repository permission check on 2026-12-28 returned `write` for each of the following collaborator accounts:

| GitHub account | Numeric ID | Repository permission | Identity/control evidence |
|---|---:|---|---|
| `Ituthema` | `94208070` | admin | Project Owner account; verified in prior collaborator-permission check |
| `itumelengthema24-alt` | `364972666` | write | Claude reports this is the account its connector authenticates as; numeric ID supplied by Claude; permission independently checked through GitHub connector |
| `alice1thema` | `290375397` | write | Numeric ID supplied by Claude; permission independently checked through GitHub connector |
| `itumelengthema90-collab` | `290453325` | write | Numeric ID supplied by Claude; permission independently checked through GitHub connector |

**Project Owner confirmation (2026-12-28):** the Project Owner stated that one other person controls all three collaborator accounts and approved retaining their existing `write` repository permissions: `itumelengthema24-alt` (`364972666`), `alice1thema` (`290375397`) and `itumelengthema90-collab` (`290453325`). For review-independence purposes, treat these three accounts as one human controller, not three independent reviewers. Claude's consolidated review reports that this same account holder agreed to Claude's connector operating through `itumelengthema24-alt`; that agreement is Owner-stated as relayed by Claude and has not been independently verified. GitHub independently reported `write` for the accounts in the earlier permission check; no permission change was requested or performed. The Project Owner's approval to retain write access does not designate any of these accounts as a ruleset bypass actor. Do not count reviews from these three accounts as independent of one another unless the Project Owner establishes a different controller relationship.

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
- Do not add Claude, Gemini.ai or other AI connector identities as bypass actors merely because they are assigned reviewers. However, GitHub permissions attach to the underlying account: if an AI connector operates through an account with write/admin permission, that connector can potentially exercise that account's repository authority. No account or AI agent is restricted to read-only operation by project policy. Agents may use their available connected-account capabilities subject to task assignment, collision controls and approval gates. Account control and connector mapping must be confirmed before treating any account as an independent human approver.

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
2. Create **Protect main - core integrity** while the existing `Protect main` ruleset remains active.
3. Create **Protect main - independent review approval gate** while both the existing ruleset and new core ruleset remain active.
4. Fetch all three live rulesets again. Verify targets, enforcement, bypass actor IDs/modes, required check contexts and integration IDs. Confirm the effective aggregated rules for `main`.
5. Exercise a normal PR path and a controlled bypass-path test using a harmless PR against a disposable `ruleset-test/*` branch. Create temporary test rulesets that duplicate the proposed core and review-gate logic but target only that disposable branch; verify that bypassing the review gate does not bypass core CI, PR, deletion or force-push protections. Remove the temporary test rulesets and branch after recording evidence. Never exercise bypass by weakening protections on `main`.
6. Only after the two new rulesets are verified and the Owner accepts the evidence, disable the old `Protect main` ruleset. Keep its exported JSON and record the old ruleset ID/state. Do not delete the old ruleset until a further explicit Owner decision.
7. Record the operator, timestamp, ruleset IDs, before/after exports and verification evidence in Issue #68.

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
- **Connector/account control (Owner-stated, not independently verified):** one person controls `itumelengthema24-alt`, `alice1thema` and `itumelengthema90-collab`; count these as one human for review independence. Claude reports that this person agreed to Claude's connector using `itumelengthema24-alt`. The GitHub permission check reported `write` for all three. Do not treat them as separate independent approvers or bypass actors.
- **Independent approval:** a relayed AI review comment is not a GitHub approval. A GitHub approval from an account controlled by the implementer or the same AI reviewer is not independent, even if GitHub technically counts it.
- **Claude independent review:** Claude's original REQUEST CHANGES review on `7bbdaab2480e7a0905735945d509dee3b29aa333` was superseded by its consolidated REQUEST CHANGES review on `dc9e89ba1f63a0ba06325cc4f0a652548dcc9792`, relayed at [PR comment #8150545411](https://github.com/Ituthema/-sa-opportunity-platform/pull/109#issuecomment-8150545411). R-1/R-2 remain blocking; R-3, N-A and N-B are being reconciled.
- Fix or separately resolve PR #108's failing mismatch-fixture test before expecting the D1 check to pass on that dependency update.
- Confirm layered bypass behaviour in a controlled review before activating the two-ruleset design.
- Obtain separate explicit Project Owner approval before importing, enabling, editing or deleting any live ruleset.

## 7. References

- [GitHub REST API: repository rulesets](https://docs.github.com/en/rest/repos/rules?apiVersion=2026-03-10)
- [GitHub Docs: about rulesets and rule layering](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
- [GitHub Docs: creating rulesets and PR-only bypass](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)
