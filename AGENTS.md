# Park Golf — Agent Collaboration Rules

## Project Goal
Build an accessible, authentic, extensible 3D park golf web application for users aged 50–80.

## Core Principles
- Follow verified official park golf rules.
- Use warm, soft low-poly 3D graphics.
- Prioritize accessibility and mobile performance.
- Separate game logic, rendering, course data, and online services.
- Deploy the frontend through GitHub Pages.
- Use Firebase for online features.

## Agent Responsibilities

### Codex
- Architecture and shared contracts
- Game engine and physics
- Rule engine
- Unit tests and security reviews

### Cursor
- Three.js rendering
- User interface and accessibility
- Character animation and audio
- Mobile user experience

### Antigravity
- Research and source verification
- Real-world course data
- Course editor
- Firebase integration
- Browser and end-to-end testing

## Development Workflow
1. Select an assigned GitHub Issue.
2. Use an isolated Git worktree and feature branch.
3. Read all relevant specifications.
4. Modify only the assigned modules.
5. Add or update tests.
6. Run lint, typecheck, tests, and build.
7. Create a pull request linked to the issue.
8. Request an independent review.
9. Resolve review comments.
10. Merge only after all required checks and approvals pass.

## Restrictions
- Never push directly to main.
- Never approve your own pull request.
- Never bypass repository protection rules.
- Never commit credentials or private keys.
- Never modify shared contracts without an approved design change.
- Never invent official park golf rules or real-world course data.
- Record sources and licenses for external content.
- Do not alter CI or security policies without maintainer approval.

## Definition of Done
- Acceptance criteria are satisfied.
- All required tests pass.
- Documentation is updated.
- External data sources are documented.
- An independent reviewer has approved the changes.
