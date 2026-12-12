import type { CourseVersion, RulesetVersion, SurfaceKind, Vec3 } from './course';

export interface BallState {
  readonly positionM: Vec3;
  readonly velocityMps: Vec3;
  readonly phase: 'at-rest' | 'in-motion' | 'holed';
}

export interface ShotInput {
  readonly shotId: string;
  readonly playerId: string;
  readonly holeId: string;
  readonly mode: 'stroke' | 'putt';
  readonly headingRad: number;
  readonly power: number;
}

export type PhysicsEvent = { readonly tick: number } & (
  | { readonly type: 'surface-changed'; readonly surface: SurfaceKind }
  | { readonly type: 'ball-collision'; readonly objectId: string }
  | { readonly type: 'boundary-crossed' }
  | { readonly type: 'ball-holed' }
  | { readonly type: 'ball-stopped' }
);

export interface Penalty {
  readonly ruleId: string;
  readonly strokes: number;
}

export type RuleEvent =
  | { readonly type: 'penalty-applied'; readonly penalty: Penalty }
  | { readonly type: 'ball-relocated'; readonly ruleId: string; readonly positionM: Vec3 };

export interface ShotResult {
  readonly shotId: string;
  readonly ball: BallState;
  readonly elapsedTicks: number;
  readonly physicsEvents: readonly PhysicsEvent[];
  readonly ruleEvents: readonly RuleEvent[];
}

export interface HoleScore {
  readonly holeId: string;
  readonly strokes: number;
  readonly penalties: readonly Penalty[];
  readonly complete: boolean;
}

export interface Scorecard {
  readonly playerId: string;
  readonly holes: readonly HoleScore[];
}

export type GameEvent =
  | { readonly type: 'shot-resolved'; readonly result: ShotResult }
  | { readonly type: 'hole-completed'; readonly holeId: string; readonly playerId: string }
  | { readonly type: 'session-completed' };

export interface GameSession {
  readonly schemaVersion: 1;
  readonly sessionId: string;
  readonly course: CourseVersion;
  readonly ruleset: RulesetVersion;
  readonly state: 'in-progress' | 'completed';
  readonly currentHoleId: string | null;
  readonly scorecards: readonly Scorecard[];
}
