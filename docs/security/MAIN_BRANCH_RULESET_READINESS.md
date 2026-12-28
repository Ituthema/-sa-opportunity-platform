# Main-branch ruleset readiness report

- **Task:** MAIN-BRANCH-RULESET-READINESS (Issue #68)
- **Implementation owner:** ChatGPT
- **Independent reviewer:** Claude (read-only); Gemini.ai or another AI agent may be assigned an additional independent review by the Project Owner.
- **Audit baseline:** `main@167ac64f27548c51baf86f8dad1d2107be0c7963`
- **Working branch:** `security/main-ruleset-readiness`
- **Status:** Submitted in [PR #109](https://github.com/Ituthema/-sa-opportunity-platform/pull/109); independent review and exact-head CI pending. Fetch the live PR head before review.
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

The Project Owner account `Ituthema` was previously verified as repository admin, numeric GitHub user ID `94208070`. No other human collaborator identity and numeric ID has been verified for this proposal. Add additional Owner-designated collaborators only after checking each account's current repository permission and numeric ID.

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
- Do not add Claude, Gemini.ai or other AI connector identities. Their status is independent read-only reviewer eligibility, not a GitHub bypass identity.

### Why the rules are split

GitHub documents that multiple rulesets can target the same branch and their rules are aggregated; where the same rule differs, the most restrictive version applies. A bypass actor is configured on a particular ruleset. The intended design is therefore to keep PR enforcement, required checks, deletion protection and force-push protection in a no-bypass ruleset, while placing the review-count requirement in a separate ruleset with PR-only bypass. An authorised bypass of the review gate must not be treated as a bypass of the core ruleset.

This layered interaction must be confirmed during a controlled pre-activation review of the imported rulesets. No live test or activation is claimed here. The Project Owner must approve the final JSON and application plan separately.

## 4. Compatibility and validation

- Both files use the documented repository ruleset import/API shape: `name`, `target`, `enforcement`, `bypass_actors`, `conditions` and `rules`.
- Both target only `refs/heads/main`.
- The core ruleset has no bypass actors.
- The review gate uses the documented `User` actor type, verified numeric user ID, and branch-only `pull_request` bypass mode.
- Both ruleset objects were parsed as JSON and passed local structural assertions for target, enforcement, rule types and actor types during generation.
- This is structural validation against the documented API shape, not a live GitHub import/API acceptance test. GitHub's create/import operation has not been called because applying rules is outside this task's approval boundary.
- No paid GitHub feature is required for branch rulesets on a public repository; no Codespaces or local PC requirement is introduced.

## 5. Rollback plan

If the Owner approves application and the resulting protection blocks a legitimate workflow:

1. Open **Settings → Rules → Rulesets** and identify the two rulesets by their exact names.
2. First disable only the newly added **Protect main - independent review approval gate** ruleset. This removes the added approval-count gate while retaining the core checks and branch-integrity protections.
3. If the core ruleset itself causes a verified compatibility problem, temporarily disable the new core ruleset and restore the prior `Protect main` configuration from the pre-change export/evidence. Do not delete the existing ruleset until the replacement has been verified.
4. Recheck the effective rules for `main`, then verify a normal test PR and a Project Owner PR-only bypass scenario without weakening the required CI checks.
5. Record the change, reason, operator, timestamp, resulting ruleset IDs and verification evidence in Issue #68.
6. Re-enable the intended ruleset configuration after the defect is corrected.

Before any application, export the existing ruleset `29433203` and record its full JSON. The proposal files do not replace that backup.

## 6. Outstanding gates

- Claude independent review of this proposal and the exact PR head.
- Fix or separately resolve PR #108's failing mismatch-fixture test before expecting the D1 check to pass on that dependency update.
- Verify any additional Project Owner-designated human collaborator account IDs and repository permissions.
- Confirm layered bypass behavior in a controlled review before activating the two-ruleset design.
- Obtain separate explicit Project Owner approval before importing, enabling, editing or deleting any live ruleset.

## 7. References

- [GitHub REST API: repository rulesets](https://docs.github.com/en/rest/repos/rules?apiVersion=2026-03-10)
- [GitHub Docs: about rulesets and rule layering](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
- [GitHub Docs: creating rulesets and PR-only bypass](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)
