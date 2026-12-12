import type { CourseDefinition, GameSession, MultiplayerEvent, Replay, ShotResult } from '../src';

export const course = {
  schemaVersion: 1,
  ref: { id: 'practice', version: '0.1.0' },
  name: '연습 홀',
  reconstruction: 'fictional',
  holes: [
    {
      id: 'hole-1',
      par: 3,
      teeM: { x: 5, y: 0, z: 45 },
      cup: { positionM: { x: 5, y: 0, z: 5 }, radiusM: 0.1 },
      terrain: {
        originM: { x: 0, z: 0 },
        spacingM: 50,
        columns: 2,
        rows: 2,
        heightsM: [0, 0, 0, 0],
      },
      defaultSurface: 'fairway',
      surfaceZones: [],
      inBoundsM: [
        { x: 0, z: 0 },
        { x: 10, z: 0 },
        { x: 10, z: 50 },
        { x: 0, z: 50 },
      ],
    },
  ],
} as const satisfies CourseDefinition;

export const session = {
  schemaVersion: 1,
  sessionId: 'session-1',
  course: course.ref,
  ruleset: { id: 'fixture-only', version: '0.0.1' },
  state: 'in-progress',
  currentHoleId: 'hole-1',
  scorecards: [
    { playerId: 'player-1', holes: [{ holeId: 'hole-1', strokes: 0, penalties: [], complete: false }] },
  ],
} as const satisfies GameSession;

const shot = {
  shotId: 'shot-1',
  playerId: 'player-1',
  holeId: 'hole-1',
  mode: 'stroke',
  headingRad: 0,
  power: 0.5,
} as const;

export const shotResult = {
  shotId: shot.shotId,
  elapsedTicks: 60,
  ball: {
    positionM: { x: 5, y: 0, z: 25 },
    velocityMps: { x: 0, y: 0, z: 0 },
    phase: 'at-rest',
  },
  physicsEvents: [{ type: 'ball-stopped', tick: 60 }],
  ruleEvents: [],
} as const satisfies ShotResult;

export const multiplayerEvent = {
  schemaVersion: 1,
  matchId: 'match-1',
  eventId: 'event-1',
  sequence: 1,
  payload: { type: 'shot-accepted', shot },
} as const satisfies MultiplayerEvent;

export const replay = {
  schemaVersion: 1,
  engineVersion: '0.0.1',
  course: session.course,
  ruleset: session.ruleset,
  ticksPerSecond: 60,
  events: [
    { type: 'shot-input', shot },
    { type: 'game-event', event: { type: 'shot-resolved', result: shotResult } },
  ],
} as const satisfies Replay;
