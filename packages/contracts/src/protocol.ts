import type { CourseVersion, RulesetVersion } from './course';
import type { BallState, GameEvent, ShotInput, ShotResult } from './game';

export type MultiplayerPayload =
  | {
      readonly type: 'match-started';
      readonly playerIds: readonly string[];
      readonly course: CourseVersion;
      readonly ruleset: RulesetVersion;
    }
  | { readonly type: 'shot-accepted'; readonly shot: ShotInput }
  | { readonly type: 'shot-resolved'; readonly result: ShotResult }
  | { readonly type: 'turn-changed'; readonly playerId: string }
  | { readonly type: 'hole-changed'; readonly holeId: string }
  | { readonly type: 'match-completed' };

export interface MultiplayerEvent<Payload extends MultiplayerPayload = MultiplayerPayload> {
  readonly schemaVersion: 1;
  readonly matchId: string;
  readonly eventId: string;
  readonly sequence: number;
  readonly payload: Payload;
}

export type ReplayEvent =
  | { readonly type: 'ball-placed'; readonly ball: BallState }
  | { readonly type: 'shot-input'; readonly shot: ShotInput }
  | { readonly type: 'game-event'; readonly event: GameEvent };

export interface Replay {
  readonly schemaVersion: 1;
  readonly engineVersion: string;
  readonly course: CourseVersion;
  readonly ruleset: RulesetVersion;
  readonly ticksPerSecond: number;
  readonly events: readonly ReplayEvent[];
}
