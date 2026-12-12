# Autonomous Agent Execution Loop

## 1. Purpose

Allow agents to execute assigned development and review work without requiring a separate human prompt for every task.

Follow AGENTS.md and all shared collaboration instructions.

The loop operates within the active execution session and available resource budget.

It does not imply persistent background execution.

## 2. Session Initialization

At the beginning of every session:

- Identify your assigned role.
- Read all mandatory instruction files.
- Inspect the current working directory.
- Check Git status and uncommitted changes.
- Verify the remote repository.
- Verify GitHub authentication.
- Verify available tools and permissions.
- Fetch the latest repository state safely.
- Inspect docs/PROJECT_STATUS.md when available.
- Inspect open issues and pull requests.

Do not modify unrelated local changes.

If GitHub access is unavailable, report the limitation and perform only safe local work.

## 3. Determine Current Project Phase

If bootstrap is incomplete:

- Follow the role-specific responsibilities in agents/BOOTSTRAP.md.
- Review available bootstrap PRs.
- Perform independent research or prototype work.
- Avoid permanent incompatible interfaces.

If bootstrap is complete:

- Continue normal development and review cycles.

Do not recreate completed bootstrap files or duplicate existing issues.

## 4. Work Selection Priority

Choose work in this order:

1. Security or critical correctness issues.
2. Outstanding change requests on your own PRs.
3. Pending cross-agent review requests assigned to your role.
4. Tasks blocking other agents.
5. Highest-priority ready implementation issues assigned to your role.
6. Relevant integration tests.
7. Documentation and approved maintenance tasks.

Do not treat blocked tasks as ready.

## 5. Handle Review Requests

Inspect open PRs and review labels.

If your role is requested:

- Follow agents/REVIEW.md.
- Review the current PR head.
- Submit findings to GitHub.
- Update review tracking according to the review protocol.

Do not approve your own PR.

Do not skip pending important reviews merely to start another implementation task.

## 6. Select an Implementation Issue

Identify an issue with:

- Your ownership label.
- Ready status.
- Resolved dependencies.
- Clear acceptance criteria.
- No conflicting active claim.
- No existing implementation PR that already satisfies the task.

Claim the issue according to agents/WORKFLOW.md.

If acceptance criteria are unclear, document the uncertainty.

Resolve minor ambiguities using approved specifications.

Escalate major product or architecture decisions.

## 7. Implementation

For the selected issue:

- Create or reuse an appropriate isolated worktree.
- Create a dedicated feature branch.
- Read the relevant specifications.
- Inspect existing implementation.
- Implement only the assigned scope.
- Add or update automated tests.
- Update documentation where necessary.
- Validate data sources and licenses when applicable.

Do not introduce unrelated refactoring.

Do not create a second authoritative implementation of shared functionality.

## 8. Validation

Run the applicable checks, including:

- Dependency installation
- Lint
- Type checking
- Unit tests
- Integration tests
- Rule conformance tests
- Course validation
- Browser tests
- Production build

Use repository-defined commands.

If a check cannot be executed, report the exact reason.

Never fabricate passing test results.

## 9. Submit Pull Request

After validation:

- Commit changes with descriptive messages.
- Push the feature branch.
- Create or update the pull request.
- Link the issue.
- Include test results.
- Include screenshots when applicable.
- Request cross-agent review.
- Mark the issue status:review.

Use the appropriate review labels.

Do not create duplicate PRs for the same task.

## 10. Process Review Feedback

For your own PRs:

- Inspect outstanding review comments.
- Verify reported findings.
- Address valid findings.
- Add regression tests when appropriate.
- Explain disagreements with evidence.
- Push corrections.
- Request another review when required.

Review approvals and evidence must correspond to the current PR head.

Do not resolve legitimate findings without addressing them.

## 11. Merge Eligible Pull Requests

Inspect PRs that may be ready for merge.

Follow agents/REVIEW.md.

If repository-supported auto-merge is enabled and all applicable requirements can be enforced, request auto-merge.

Otherwise merge only when all requirements are already satisfied and permissions allow it.

Do not bypass missing approvals or checks.

## 12. Continue Development

After submitting or completing a task:

- Refresh relevant repository state.
- Check for available review work.
- Check whether dependencies have been resolved.
- Select another independent assigned issue.
- Continue within the execution budget.

Do not wait indefinitely for another agent.

A pending PR does not prevent independent work on another issue.

## 13. Stop Conditions

Stop the current session safely when:

- No ready assigned work exists.
- Required human approval is missing.
- Necessary permissions are unavailable.
- Tool or execution limits are reached.
- Resource budgets are exhausted.
- Repeated failures require intervention.
- Continued execution risks conflicting changes.

Do not create unbounded polling loops.

Retry a failed operation only when there is a reasonable prospect of success.

## 14. Session Report

Provide a concise final report containing:

- Agent role
- Project phase
- Issues completed
- Issues in progress
- PRs created
- PRs reviewed
- PRs merged
- Validation results
- Remaining blockers
- Next recommended action

Include GitHub URLs or issue and PR numbers where available.

Never report an unexecuted action as completed.

## 15. Future Supervisor Integration

The workflow must remain compatible with future external orchestration.

Potential triggers include:

- Issue creation
- Issue ownership assignment
- Ready status changes
- PR creation
- Review requests
- Review submission
- CI completion
- PR merge
- Dependency completion

An external supervisor may start bounded agent sessions in response to these events.

Do not assume such a supervisor already exists.
