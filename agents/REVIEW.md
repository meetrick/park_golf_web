# Pull Request Review & Merge Protocol

## 1. Purpose

Ensure code quality through cross-agent reviews, automated validation, and controlled merging.

Every implementation PR must be reviewed according to its risk and scope.

## 2. Reviewer Assignment

Default reviewer mapping:

### Codex-authored PRs

- Primary reviewer: Antigravity
- Additional reviewer: Cursor when relevant

### Cursor-authored PRs

- Primary reviewer: Codex
- Additional reviewer: Antigravity when relevant

### Antigravity-authored PRs

- Primary reviewer: Codex
- Additional reviewer: Cursor when relevant

Architecture, shared contract, security, and bootstrap PRs should receive review from both other agent roles.

Review assignments may be adjusted according to the affected modules.

## 3. Review Requests

Use the appropriate logical review labels:

- review:codex
- review:cursor
- review:antigravity

Request actual GitHub reviewers when valid independent identities are available.

If agents share an authenticated identity, use review comments and explicitly report the limitation.

A review label is a task signal, not an approval.

## 4. Review Procedure

For each assigned PR:

- Read the linked issue.
- Read the acceptance criteria.
- Inspect the current PR head commit.
- Inspect the complete relevant diff.
- Review related specifications.
- Check affected module ownership.
- Run relevant tests in an isolated worktree.
- Inspect available CI results.
- Submit findings directly to the PR.

Do not modify another agent's feature branch without explicit coordination.

## 5. General Review Checklist

Check:

- Correctness
- Acceptance criteria
- Architecture compatibility
- Shared contract compatibility
- Regression risks
- Missing tests
- Error handling
- Security
- Data integrity
- Performance
- Maintainability
- Documentation
- Licensing
- Source accuracy

Do not block PRs over subjective style preferences unless they violate approved standards.

## 6. Specialized Reviews

### Game Engine

Check:

- Physics correctness
- Rule correctness
- Score calculation
- Edge cases
- Replay consistency
- Reproducibility

### Game Client

Check:

- Accessibility
- Mobile usability
- Visual clarity
- Rendering performance
- Game state integration
- Resource disposal

### Course Content

Check:

- Source verification
- Data licenses
- Course schema
- Geometry validity
- Reconstruction level
- Clear distinction between verified and estimated data

### Firebase

Check:

- Authentication
- Authorization
- Security Rules
- Input validation
- Match membership
- Duplicate-event protection
- Trusted score validation
- Cost control
- Credential handling

## 7. Review Findings

Use severity categories:

- BLOCKER
- HIGH
- MEDIUM
- LOW
- SUGGESTION

Each finding should include:

- Severity
- File or module
- Specific problem
- Reasoning
- Suggested correction
- Relevant evidence or test case

BLOCKER and HIGH findings must be resolved before merge.

MEDIUM findings must be resolved or explicitly accepted with documented reasoning.

LOW findings and suggestions may be deferred when appropriate.

## 8. Review Evidence

Every review must identify:

- Reviewer role
- Authenticated GitHub identity where available
- Reviewed commit SHA
- Review outcome
- Tests executed
- Outstanding findings

Possible outcomes:

- APPROVED
- CHANGES_REQUESTED
- COMMENT_ONLY
- BLOCKED

Use actual GitHub approval only when the authenticated identity is eligible.

A comment containing APPROVED is not a substitute for a required GitHub approval.

## 9. Shared GitHub Identity

Agents may share the same GitHub account.

When this occurs:

- Perform technical cross-reviews.
- Record reviewer roles and reviewed commit SHAs.
- Submit review findings as comments.
- Do not attempt self-approval.
- Do not impersonate another reviewer.
- Do not bypass required independent approval.

If no independent reviewer is available, request an eligible reviewer or project owner intervention.

The PR author cannot satisfy their own required independent approval, even when the repository owner and author are the same account.

## 10. Changes After Review

When the PR head changes:

- Inspect the new commits.
- Revalidate affected code.
- Request another review when previous evidence is stale.
- Honor GitHub stale approval requirements.

Do not rely on approval of an outdated commit.

Do not remove valid review requests merely to unblock merging.

## 11. Merge Requirements

A PR is eligible for merge only when:

- It is not a draft.
- Acceptance criteria are satisfied.
- Required CI checks pass.
- Required independent approvals exist.
- Required technical reviews are complete.
- Blocking findings are resolved.
- Relevant review evidence is current.
- Merge conflicts are resolved.
- Repository protection policies are satisfied.
- Required human approval is recorded where applicable.

An absent or unconfigured required check must not be interpreted as a passing check.

## 12. Merge Authorization

Agents may merge eligible PRs when their assigned permissions and repository policies permit it.

Prefer squash merge unless an approved project policy specifies otherwise.

Repository-supported auto-merge may be used when applicable safeguards are enforced.

Never:

- Use administrative overrides.
- Bypass branch protection.
- Disable required checks.
- Forge approvals.
- Merge unreviewed or failing code.
- Merge a PR containing unresolved blocking issues.
- Change security policies to enable your own merge.

If merge authorization is unclear, request owner guidance.

## 13. Post-Merge Verification

After merge:

- Confirm the merged PR state.
- Confirm the linked issue is appropriately closed or updated.
- Confirm relevant CI or deployment results when available.
- Identify newly unblocked tasks.
- Report unexpected failures.

Do not claim deployment succeeded merely because a PR was merged.

## 14. GitHub Pages Release

Deploy only through the approved GitHub Actions workflow.

Production frontend deployment must use approved merged code.

Verify:

- Repository-specific base path
- Static asset loading
- SPA navigation
- Mobile browser loading
- Application smoke tests

Production Firebase deployment remains separately controlled.

## 15. Review Completion

After submitting your review:

- Remove your review-request label only when the review is recorded.
- Preserve other agents' pending review labels.
- Reapply review requests when further review is required.

Continue with agents/EXECUTION_LOOP.md.
