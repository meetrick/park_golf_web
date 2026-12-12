# Project Bootstrap Protocol

## 1. Purpose

Establish the initial development foundation for all agents.

Bootstrap is a one-time project phase.

Do not repeat completed bootstrap work during subsequent sessions.

Inspect the repository, merged PRs, and project status before deciding whether bootstrap is required.

## 2. Bootstrap State

Maintain docs/PROJECT_STATUS.md after bootstrap begins.

Supported project phases:

- BOOTSTRAP
- MVP_DEVELOPMENT
- ONLINE_DEVELOPMENT
- CONTENT_EXPANSION
- RELEASE
- MAINTENANCE

The default phase is BOOTSTRAP when no approved project status exists.

Codex coordinates project phase transitions through reviewed pull requests.

Do not independently declare bootstrap complete.

## 3. Initial Repository State

The initial repository contains:

- AGENTS.md
- README.md
- LICENSE
- agents/ instruction files

Preserve these files.

Inspect existing work before creating additional files.

Do not reset, overwrite, or discard uncommitted owner changes.

## 4. Codex Bootstrap Responsibilities

Create the initial GitHub task structure before starting substantial implementation.

Establish:

- Shared architecture
- TypeScript monorepo
- Shared contracts
- Module ownership
- Development commands
- Testing infrastructure
- CI/CD
- GitHub Pages deployment
- Issue and PR templates
- Development roadmap

Create or update:

- CONTRIBUTING.md
- docs/PROJECT_STATUS.md
- docs/MASTER_SPEC.md
- docs/GAME_DESIGN.md
- docs/ARCHITECTURE.md
- docs/RULEBOOK.md
- docs/PHYSICS_SPEC.md
- docs/COURSE_SPEC.md
- docs/MULTIPLAYER_SPEC.md
- docs/UI_GUIDELINES.md
- docs/DATA_SOURCES.md
- docs/ROADMAP.md

Avoid duplicating instructions already maintained under agents/.

Use placeholders only when clearly labeled as drafts.

Do not claim unverified rules or technical features are complete.

## 5. Proposed Repository Structure

Use a lightweight monorepo.

- apps/web/
- apps/course-editor/
- packages/contracts/
- packages/game-engine/
- packages/physics-engine/
- packages/rule-engine/
- packages/renderer/
- packages/ui/
- packages/course-engine/
- packages/online-service/
- content/rules/
- content/courses/
- content/assets/
- content/research/
- firebase/
- tests/
- docs/
- .github/

Adjust this structure only with documented justification.

Codex owns root workspace configuration.

Module owners manage their own package configuration after bootstrap.

## 6. Shared Contracts

Define initial contracts for:

- Coordinates and units
- Course and hole definitions
- Terrain and surfaces
- Ball state
- Shot input
- Shot result
- Game events
- Physics events
- Rule events
- Penalties
- Scorecards
- Game sessions
- Multiplayer events
- Replay events
- Course versions
- Ruleset versions

Document coordinate conventions and serialization requirements.

Use representative fixtures for integration.

## 7. GitHub Initialization

Create or reuse labels:

Agent ownership:

- agent:codex
- agent:cursor
- agent:antigravity

Task status:

- status:ready
- status:in-progress
- status:review
- status:blocked

Priority:

- priority:p0
- priority:p1
- priority:p2

Task types:

- type:architecture
- type:feature
- type:bug
- type:research
- type:course
- type:rule
- type:test
- type:security

Approval:

- human-review

Review requests:

- review:codex
- review:cursor
- review:antigravity

Do not create duplicate labels or issues.

Do not modify repository permissions or branch protection settings without owner approval.

Report missing required repository protections.

## 8. Initial Issues

Create GitHub Issues for:

### Codex

- Project bootstrap and architecture
- Shared contracts
- CI/CD and GitHub Pages
- Ball physics
- Rule engine
- Score calculation
- Multiplayer protocol

### Cursor

- Visual design system
- Accessibility guidelines
- Soft low-poly asset library
- Isolated gameplay prototype
- Three.js rendering
- Mobile gameplay controls
- Character animation
- Scorecard and results UI

### Antigravity

- Official rule research
- Seoul course research
- Incheon course research
- Gyeonggi course research
- Course schema validation
- Initial course content
- Course editor MVP
- Firebase Emulator setup
- Authentication and leaderboard
- Online match services
- Browser integration testing

### Integration

- First playable hole
- Three-hole MVP
- Accessibility verification
- Release and security audit

Assign exactly one primary agent to each issue.

Split shared integration tasks into independently owned subtasks when necessary.

Include dependencies, priorities, owned paths, and acceptance criteria.

Create ready research and design issues immediately.

## 9. Cursor Bootstrap Responsibilities

While Codex prepares the foundation:

- Draft visual and accessibility specifications.
- Create isolated visual prototypes.
- Develop original procedural assets.
- Identify rendering contract requirements.
- Review the bootstrap PR.

Avoid modifying root workspace files.

## 10. Antigravity Bootstrap Responsibilities

While Codex prepares the foundation:

- Research official park golf rules.
- Research representative regional courses.
- Verify external data sources and licenses.
- Prepare Firebase architecture recommendations.
- Identify course schema requirements.
- Review the bootstrap PR.

Avoid modifying root workspace files.

## 11. Bootstrap Pull Request

Codex must:

- Submit a bootstrap PR.
- Link relevant GitHub Issues.
- Add review:cursor and review:antigravity labels.
- Document architecture decisions.
- Provide test and build results.
- Record unresolved limitations.

Cursor and Antigravity must review the bootstrap PR according to agents/REVIEW.md.

Do not merge until applicable review and CI requirements are satisfied.

If independent GitHub approval is unavailable, request project owner intervention.

## 12. Bootstrap Completion Criteria

Bootstrap is complete when:

- Shared architecture is documented.
- Module boundaries are defined.
- Initial contracts exist.
- Workspace installation succeeds.
- Type checking succeeds.
- Initial tests pass.
- Static application build succeeds.
- CI configuration is present and validated.
- Initial GitHub Issues exist.
- Ownership and dependencies are documented.
- Bootstrap PR is reviewed and merged.

GitHub Pages deployment may require an owner-controlled setting.

Record unavailable permissions as blockers rather than claiming deployment success.

## 13. Transition to MVP Development

After bootstrap completion:

- Update the project phase to MVP_DEVELOPMENT.
- Follow agents/EXECUTION_LOOP.md.
- Begin dependent implementation tasks.
- Prioritize a complete playable hole before broader features.

Do not repeatedly execute bootstrap initialization.
