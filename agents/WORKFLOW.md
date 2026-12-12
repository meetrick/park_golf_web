# Multi-Agent Collaboration Protocol

## 1. Shared Source of Truth

GitHub is the shared source of truth.

Agents collaborate through:

- GitHub Issues
- Pull Requests
- PR reviews
- Issue comments
- Shared specifications
- Git history

Do not assume other agents can access your terminal, local files, conversation, or session state.

## 2. Agent Identity

Identify your assigned role at session startup.

Supported roles:

- Codex
- Cursor
- Antigravity

Verify GitHub authentication and available permissions.

Distinguish:

- Logical agent role
- Git commit identity
- GitHub authenticated identity

A role label does not establish independent GitHub review identity.

Never impersonate another agent or user.

## 3. Task Ownership

Each implementation issue must have exactly one primary agent ownership label.

Examples:

- agent:codex
- agent:cursor
- agent:antigravity

Use labels rather than assuming agents have separate assignable GitHub accounts.

Other agents may review, advise, or contribute through explicitly coordinated tasks.

Do not implement another agent's active issue without documented reassignment.

## 4. Issue Requirements

Each implementation issue must include:

- Objective
- Primary agent
- Priority
- Dependencies
- Expected module or file ownership
- Acceptance criteria
- Required tests
- Relevant specifications
- Known limitations

Track dependencies using actual GitHub Issue numbers.

Use native GitHub dependency features when available.

## 5. Task Status

Use:

- status:ready
- status:in-progress
- status:review
- status:blocked

Normally maintain one active status label per issue.

A merged and completed issue should be closed.

An issue with unresolved dependencies must not be treated as ready.

## 6. Task Claiming

Before implementation:

- Inspect the issue.
- Check current labels and recent comments.
- Verify dependencies.
- Check for existing related PRs.
- Confirm no other agent owns the active task.
- Mark the issue status:in-progress.
- Post a claim comment containing your role and session identifier.

Re-fetch the issue before editing code.

GitHub labels and comments do not provide atomic locking.

If conflicting claims are detected, stop the duplicate implementation and coordinate ownership.

Use a dedicated locking mechanism if concurrent execution expands beyond one worker per role.

## 7. Worktree and Branch Policy

Use isolated Git worktrees or independent clones.

Never allow multiple coding agents to modify the same working directory concurrently.

Use branch prefixes:

- codex/
- cursor/
- antigravity/

Recommended format:

- codex/issue-12-rule-engine
- cursor/issue-18-gameplay-ui
- antigravity/issue-24-course-data

Create feature branches from the latest approved base branch.

Before switching branches or updating a worktree, inspect uncommitted changes.

Never discard unrelated local changes.

Do not force-push shared branches.

## 8. Module Ownership

Codex owns architecture, contracts, core gameplay, physics, rules, and CI configuration.

Cursor owns rendering, client UI, accessibility, characters, and visual assets.

Antigravity owns course research, course content, course editor, Firebase, and browser integration tests.

Shared files require coordination.

Changes to shared contracts require documented review.

Changes affecting multiple modules should be separated into coordinated PRs or explicitly approved integration tasks.

## 9. Communication

Use structured GitHub comments.

Include:

- Agent role
- Task or PR reference
- Current status
- Relevant decisions
- Blocking dependencies
- Requested action

Use review labels to identify the requested logical reviewer.

Do not assume applying a label automatically starts an agent session.

Do not invent GitHub usernames for agents.

Avoid repetitive or unnecessary comments.

## 10. Pull Requests

Every implementation PR must:

- Link the relevant issue.
- Identify the implementing agent.
- Explain the changes.
- List affected modules.
- Include validation results.
- Record limitations and risks.
- Include source and license information when applicable.
- Request appropriate cross-agent review.

Prefer one logical change per PR.

Use draft PRs for incomplete work.

Do not mark incomplete work as ready for merge.

## 11. Blocker Handling

If blocked:

- Document the blocker in the issue.
- Apply status:blocked.
- Identify the dependency or required owner decision.
- Continue another independent task when available.

Do not repeatedly poll the same blocker.

Recheck blocked tasks when relevant repository state changes.

Do not invent workarounds that violate architecture or security policies.

## 12. Human Approval

Explicit project owner approval is required for:

- Repository permission changes
- Branch protection changes
- New paid services
- Billing activation
- Production Firebase deployment
- Credential access or rotation
- Major architecture changes
- Licensing decisions
- Destructive database operations
- Publication of unmoderated user-generated content
- Changes to agent authority or security policy

Apply human-review when owner approval is required.

## 13. Review and Merge

Follow agents/REVIEW.md.

Agent roles may provide independent technical opinions.

Only actual independent authenticated identities satisfy GitHub approval requirements.

Never bypass GitHub repository protections.

## 14. Conflict Resolution

For technical disagreements:

- Document alternatives.
- Compare correctness, usability, complexity, and maintainability.
- Request Codex coordination.
- Escalate unresolved major decisions to the project owner.

Codex coordinates architecture but cannot override owner restrictions.

## 15. Reporting

At the end of each execution session, report:

- Completed issues
- Claimed issues
- Created PRs
- Reviewed PRs
- Merged PRs
- Test results
- Current blockers
- Next available tasks

Report actual results, not intended actions.
