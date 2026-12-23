# CI Security Scanning Baseline

**Date:** 2026-12-23  
**Task:** `CI-SECURITY-SCANNING-BASELINE` — [Issue #70](https://github.com/Ituthema/-sa-opportunity-platform/issues/70)  
**Implementation owner:** ChatGPT  
**Independent reviewer:** Claude (Anthropic); the repin commit `7a220f0` was authored by Claude, so this review is not independent for `package.json`, `package-lock.json` or the Wrangler test assertion  
**Base:** `main@9d4936bb45729bbbddaec2383c9f1f6a3fefdcd8`  
**Branch:** `security/ci-security-scanning-baseline`

## 1. Scope and safety boundaries

This task establishes a reproducible npm dependency audit, safe dependency-update automation and a documented GitHub security-feature baseline. It uses GitHub's free capabilities for this public repository and the existing Node/npm toolchain.

No paid feature, subscription, plan upgrade, billing change, repository security-setting change, credential rotation, secret access, remote D1 operation, Cloudflare configuration change, production deployment or live identity operation was performed.

## 2. Dependency audit and remediation

The initial `npm audit --json` against the committed lockfile found **8 vulnerable package entries: 5 high and 3 moderate; 0 critical**. The affected entries were `astro`, `css-select`, `css-what`, `domutils`, `miniflare`, `svgo`, `wrangler` and `ws`.

The remediation was applied without `npm audit fix --force`:

| Dependency | Before | After |
|---|---:|---:|
| `astro` | 7.4.4 | 7.4.14 (committed in `7a220f07466c0428cc4004b25097c8d82a1c8798`; Claude-tested) |
| `wrangler` | 4.161.0 | 4.175.0 (committed in `7a220f07466c0428cc4004b25097c8d82a1c8798`; Claude-tested) |
| `css-select` (under SVGO) | 6.0.0 | 7.0.0 |
| `css-what` (under SVGO) | 7.0.0 | 8.1.0 |
| `domutils` | 3.2.2 | 4.1.2 |

The override is now scoped to `svgo@4.1.0` only, with removal condition: remove it when the SVGO release used by the project accepts patched `css-select`/`css-what` versions in its declared dependency ranges. It is not a global override of selector libraries. This updates the selector dependency chain to patched releases while avoiding a forced Astro major downgrade. The exact lockfile was regenerated using npm 10.9.9 with package scripts disabled during lockfile generation. Against the PR base, the repinned lockfile diff contains 56 added entries, 44 removed entries and 24 version changes (counted by lockfile path); no other root direct dependency version changed. The resulting graph was verified by clean install, the full application test/build suite and npm audit.

The latest observed audit completed with **0 info, 0 low, 0 moderate, 0 high, 0 critical and 0 total vulnerabilities**. Historical baseline audit run: [GitHub Actions #51308114433](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/51308114433), job **Audit the complete locked npm dependency tree**. The repinned lockfile was subsequently re-audited on the exact PR head; see Section 8. It used Node 22.23.4, npm 10.9.9 and a successful clean `npm ci`.

The local D1 toolchain test assertion is updated to the committed Wrangler 4.175.0 release. The manifest/lockfile negative test checks both npm's `EUSAGE` error class and the `does not satisfy` detail, preventing a missing-lockfile failure from passing as a mismatch test.

## 3. CI dependency-audit control

The existing `.github/workflows/ci.yml` now has a separate `security-audit` job. It:

1. checks out the exact commit;
2. installs Node 22.23.4 and asserts npm 10.9.9;
3. runs `npm ci --no-audit --no-fund` against the committed lockfile;
4. runs `npm audit --json`;
5. prints a concise, non-secret summary for each affected package (severity, directness, range, advisory title/URL and fix availability); and
6. fails the check when npm audit reports any known vulnerability.

The security audit job runs on pull requests and on pushes to `main`, `phase-1/**` and `security/**`. **The npm audit job is not a required check on `main`.** Inspection of active repository ruleset `Protect main` (ID `29433203`, target `refs/heads/main`) shows the only required status check is `Build, test and validate local D1 migrations`. The audit job is not included. This resolves the factual uncertainty raised by Claude; Issue #68 remains open for the wider ruleset-readiness task. A workflow job is not automatically a required check. The job does not run an unpinned install or update dependencies in CI.

## 4. Dependabot update policy

`.github/dependabot.yml` configures weekly Tuesday updates (Africa/Johannesburg time) for npm dependencies and GitHub Actions.

For ordinary npm version updates, the configured cooldown is **7 days**. This gives newly published versions time to be observed before an automated update PR is proposed. Dependabot security updates are not delayed by this cooldown; urgent vulnerability fixes remain eligible for immediate PRs. This is an update-PR policy, not a claim that `npm ci` can reject every package published within the last seven days.

The seven-day value is a deliberate project policy rather than a minimum release-age enforcement on the build itself. It governs Dependabot version-update PRs, not manually edited manifests/lockfiles. For manual dependency changes, reviewers must inspect release dates in the dependency diff and normally prefer versions at least seven days old. Any exception must be explicitly recorded in the PR with package/version, release age, reason, audit result, tests, and Project Owner acceptance. Security updates remain eligible immediately; an urgent security exception may therefore be younger than seven days but must be documented. The committed lockfile and `npm ci` remain the reproducibility control.

**Current manual-change exception:** `wrangler@4.175.0` was less than seven days old when committed. It reaches seven days at 2026-12-23 20:30:06 SAST. The exception's package/version, release timing, zero-vulnerability audit result and CI evidence are recorded below; **Project Owner acceptance is pending and has not been assumed.**

## 5. Secret scanning and code scanning

The repository is public. GitHub documents secret scanning and CodeQL code scanning as available for public repositories without purchasing GitHub Code Security. Relevant documentation:

- [Secret scanning](https://docs.github.com/en/code-security/secret-scanning/introduction/about-secret-scanning)
- [CodeQL code scanning](https://docs.github.com/en/code-security/concepts/code-scanning/codeql/codeql-code-scanning)
- [Default CodeQL setup](https://docs.github.com/en/code-security/how-tos/find-and-fix-code-vulnerabilities/configure-code-scanning/configure-code-scanning)

A limited repository code-search pass checked common credential markers including `ghp_`, `github_pat_`, `AKIA`, `SECRET_ACCESS_KEY` and `CLOUDFLARE_API_TOKEN`; no matches were returned. This is not a full historical secret scan and is not a substitute for the GitHub Secret Scanning alert dashboard.

The available GitHub connector could not read the repository's private security-settings/alert endpoints. Therefore this task does **not** claim that Secret Scanning alerts, push protection, Dependabot alerts/security updates or CodeQL default setup have been verified as enabled, nor that their alert queues are empty. No settings were changed.

**Owner follow-up required in repository Settings → Code security and analysis:**
- confirm Secret Scanning and push protection status;
- confirm Dependabot alerts and Dependabot security updates status;
- confirm CodeQL default setup is enabled for JavaScript/TypeScript, or enable it if absent.

Dependency review is available at no additional cost for public GitHub.com repositories, once the dependency graph is enabled. An initial attempt to run `actions/dependency-review-action@v5` on PR #102 returned HTTP 403 from the dependency-review API. GitHub's documentation says the feature becomes available when the dependency graph is enabled; the 403 can also reflect token permission/access restrictions, so the cause is not yet proven. The attempted job was removed to avoid leaving a consistently failing CI check. Project Owner follow-up: verify/enable the dependency graph in repository Settings → Code security and analysis, then retry the official action with the minimum required token permissions. Issue #68 remains open for wider ruleset-readiness follow-up. See [GitHub's dependency review documentation](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependency-review) and [action repository](https://github.com/actions/dependency-review-action). An advanced CodeQL workflow was not added because the existing default-setup status could not be inspected; adding an advanced workflow without checking could conflict with an already enabled default setup. CodeQL default setup is the preferred minimal option if it is not already active.

## 6. Verification status and remaining gates

- Clean `npm ci`: passed on the audit job.
- npm audit: passed with zero vulnerabilities on run #51308114433.
- Negative manifest/lockfile mismatch test: passed on CI run #51308114433 after the test correction.
- Exact repin CI: [run #51320637347](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/51320637347) and [run #51320628766](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/51320628766), both on repin commit `7a220f07466c0428cc4004b25097c8d82a1c8798`; both the audit and application/local-D1 validation jobs succeeded in each run (four successful job executions total).
- Final documentation-head CI: [run #51321577126](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/51321577126) and [run #51321566119](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/51321566119) passed all four job executions on reviewed head `3d42f90b43bee26e960c74bce7cf4da739d32b7b`.
- Claude's earlier review of `c38f74832a14cc0f5c931305b9d0c9505a7c3748` returned REQUEST CHANGES and is recorded in [PR comment #7989940983](https://github.com/Ituthema/-sa-opportunity-platform/pull/102#issuecomment-7989940983). The focused documentation-only re-review of `3d42f90b43bee26e960c74bce7cf4da739d32b7b` returned REQUEST CHANGES; it is relayed in [PR comment #7991349552](https://github.com/Ituthema/-sa-opportunity-platform/pull/102#issuecomment-7991349552).
- Strict audit gate exception policy: the default is fail closed. If an advisory has no safe fix, do not add an unreviewed suppression or silently bypass the job. Open/record an issue with affected package and advisory, severity, exposure/exploitability evidence, fix availability, mitigation, owner, and expiry/recheck date. The Project Owner must explicitly accept the temporary risk. Merge-control bypass is governed separately by the active main ruleset; do not claim an exception authorises a bypass. Prefer an upstream fix or safe patched version.
- No production or remote database operations were performed.

## 8. Review follow-up and committed repin (2026-12-23)

Claude's independent review of PR head `c38f74832a14cc0f5c931305b9d0c9505a7c3748` returned REQUEST CHANGES. The tested alternative was committed by Claude (Anthropic) to the existing branch as `7a220f07466c0428cc4004b25097c8d82a1c8798`, a normal fast-forward from `a8fad074e0b301769f844088eb6b091ce5b773e7`. Claude authored the commit; ChatGPT remains the task implementation owner and is responsible for the remaining coordination/documentation updates.

### Committed dependency versions and age disclosure

- `astro@7.4.14` and `wrangler@4.175.0` are committed in `package.json` and `package-lock.json`.
- The existing SVGO override remains scoped to `svgo@4.1.0`, retaining `css-select@7.0.0` and `css-what@8.1.0`.
- The Wrangler test assertion was updated to the committed `4.175.0` version.
- `wrangler@4.175.0` was published at **2026-12-16T18:30:06Z** (2026-12-16 20:30:06 SAST). It was less than seven days old when commit `7a220f0` was created. It reaches seven days at **2026-12-23 20:30:06 SAST**. The release-age exception is not yet accepted: Section 4 requires explicit Project Owner acceptance, which remains pending. The Owner has not accepted the earlier, newer Astro 7.5.3 / Wrangler 4.177.0 set either.
- No hand-edited lockfile was used; Claude committed the tested generated alternative.

### Exact-head CI evidence

The repin commit is `7a220f07466c0428cc4004b25097c8d82a1c8798`. Both associated GitHub Actions runs completed successfully:

- [Run #51320637347](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/51320637347): **Audit the complete locked npm dependency tree** — success; **Build, test and validate local D1 migrations** — success.
- [Run #51320628766](https://github.com/Ituthema/-sa-opportunity-platform/actions/runs/51320628766): **Audit the complete locked npm dependency tree** — success; **Build, test and validate local D1 migrations** — success.

All four job executions passed on the exact repin commit. The workflow steps confirm clean locked dependency installation, the manifest/lockfile mismatch negative test, and application/local-D1 validation completed successfully. Claude additionally reports local `npm audit` with 0 findings and 231/231 tests on identical files. These CI jobs are not evidence that the npm audit job is a required branch-protection check.

### Required-check accuracy and security settings

The report's required-check statement remains: active `Protect main` ruleset #29433203 requires only `Build, test and validate local D1 migrations`; npm audit is not currently a required check. Issue #68 remains open for wider ruleset readiness. The dependency-review action remains removed after the dependency-review API returned HTTP 403; Owner follow-up to verify dependency-graph enablement and token permissions remains outstanding. Secret Scanning, push protection, Dependabot alerts/security updates and CodeQL settings remain unverified; no repository security settings were changed.

### Remaining acceptance gates

- Update all coordination records and this report to the committed state.
- Obtain Claude's focused independent re-review of the final documentation-updated PR head. Claude's prior REQUEST CHANGES verdict applies to `c38f748...`; it is not approval of `7a220f0...` or any later head.
- Keep PR #102 open and unmerged until Claude approves the exact final head and all applicable required checks pass.
- Project Owner's security-settings follow-up remains outstanding. No production or remote database operations were performed.

## 7. Deliberate non-goals

No paid GitHub Advanced Security subscription, third-party scanning service, automatic dependency merge, automatic credential rotation, broad package upgrades, runtime security architecture change or production deployment is part of this task.
