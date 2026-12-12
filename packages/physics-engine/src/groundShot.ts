import type {
  BallState,
  GroundPoint,
  HoleDefinition,
  PhysicsEvent,
  ShotInput,
  ShotResult,
  SurfaceKind,
} from '@park-golf/contracts';

export const TICKS_PER_SECOND = 60;
const STEP_SECONDS = 1 / TICKS_PER_SECOND;
const MAX_TICKS = 20 * TICKS_PER_SECOND;
const MAX_IMPACTS_PER_TICK = 4;
export const BALL_RADIUS_M = 0.03;
const STOP_SPEED_MPS = 0.01;
const CUP_CAPTURE_SPEED_MPS = 0.85;
const GRAVITY_MPS2 = 9.81;
const OBSTACLE_RESTITUTION = 0.55;
const CONTACT_OFFSET_M = 1e-7;

const rollingDeceleration: Record<SurfaceKind, number> = {
  tee: 0.9,
  fairway: 0.85,
  rough: 1.6,
  green: 0.45,
  sand: 3,
  water: 6,
};

export interface GroundSample {
  readonly heightM: number;
  /** 수평으로 1m 이동할 때의 고도 변화율이다. */
  readonly gradient: GroundPoint;
  readonly surface: SurfaceKind;
}

export interface GroundObstacle {
  readonly id: string;
  readonly centerM: GroundPoint;
  readonly radiusM: number;
}

export interface GroundShotEnvironment {
  readonly holeId: string;
  readonly cup: HoleDefinition['cup'];
  readonly obstacles?: readonly GroundObstacle[];
  readonly sampleGround: (point: GroundPoint) => GroundSample;
  /** 공 중심이 처음 경기 경계를 나가는 지점의 구간 비율이다. 경계에 머무르면 null이다. */
  readonly firstExitFraction: (from: GroundPoint, to: GroundPoint) => number | null;
}

export interface GroundShotResult extends Pick<ShotResult, 'shotId' | 'ball' | 'elapsedTicks' | 'physicsEvents'> {
  readonly endReason: 'stopped' | 'holed' | 'boundary' | 'time-limit';
  /** 인덱스 0은 발사 순간, 이후 인덱스는 각각 고정 tick 이후의 상태다. */
  readonly frames: readonly BallState[];
}

type Impact =
  | { kind: 'boundary'; fraction: number }
  | { kind: 'cup'; fraction: number }
  | { kind: 'obstacle'; fraction: number; obstacle: GroundObstacle };

const zeroVelocity = { x: 0, y: 0, z: 0 };

function segmentCircleEntry(
  from: GroundPoint,
  to: GroundPoint,
  center: GroundPoint,
  radiusM: number,
): number | null {
  const x = from.x - center.x;
  const z = from.z - center.z;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distanceSq = x * x + z * z - radiusM * radiusM;
  if (distanceSq < 0) return 0;

  const approach = x * dx + z * dz;
  if (approach >= 0) return null;

  const travelSq = dx * dx + dz * dz;
  const discriminant = approach * approach - travelSq * distanceSq;
  if (discriminant < 0) return null;

  const entry = (-approach - Math.sqrt(discriminant)) / travelSq;
  return entry <= 1 ? Math.max(0, entry) : null;
}

function findImpact(
  environment: GroundShotEnvironment,
  from: GroundPoint,
  to: GroundPoint,
  speed: number,
): Impact | null {
  const exit = environment.firstExitFraction(from, to);
  if (exit !== null && (!Number.isFinite(exit) || exit < 0 || exit > 1)) {
    throw new RangeError('경계 교차 비율은 0~1이어야 합니다.');
  }
  let first: Impact | null = exit === null ? null : { kind: 'boundary', fraction: exit };

  if (speed <= CUP_CAPTURE_SPEED_MPS) {
    const captureRadius = environment.cup.radiusM - BALL_RADIUS_M;
    if (captureRadius > 0) {
      const hit = segmentCircleEntry(from, to, environment.cup.positionM, captureRadius);
      if (hit !== null && (first === null || hit < first.fraction)) {
        first = { kind: 'cup', fraction: hit };
      }
    }
  }

  for (const obstacle of environment.obstacles ?? []) {
    const hit = segmentCircleEntry(from, to, obstacle.centerM, obstacle.radiusM + BALL_RADIUS_M);
    if (hit !== null && (first === null || hit < first.fraction)) {
      first = { kind: 'obstacle', fraction: hit, obstacle };
    }
  }
  return first;
}

function groundAt(environment: GroundShotEnvironment, point: GroundPoint): GroundSample {
  const sample = environment.sampleGround(point);
  if (![sample.heightM, sample.gradient.x, sample.gradient.z].every(Number.isFinite)) {
    throw new RangeError('지형 고도와 경사는 유한한 숫자여야 합니다.');
  }
  return sample;
}

function rollingVelocity(velocity: GroundPoint, ground: GroundSample): GroundPoint {
  const slope = Math.hypot(ground.gradient.x, ground.gradient.z);
  const downhill = (GRAVITY_MPS2 / (1 + slope * slope)) * STEP_SECONDS;
  const x = velocity.x - downhill * ground.gradient.x;
  const z = velocity.z - downhill * ground.gradient.z;
  const speed = Math.hypot(x, z);
  const nextSpeed = speed - rollingDeceleration[ground.surface] * STEP_SECONDS;
  if (nextSpeed <= STOP_SPEED_MPS) return zeroVelocity;
  const scale = nextSpeed / speed;
  return { x: x * scale, z: z * scale };
}

function advance(
  environment: GroundShotEnvironment,
  start: GroundPoint,
  initialVelocity: GroundPoint,
  tick: number,
  events: PhysicsEvent[],
): { point: GroundPoint; velocity: GroundPoint; end?: 'holed' | 'boundary' } {
  let point = start;
  let velocity = initialVelocity;
  let remaining = STEP_SECONDS;

  for (let count = 0; count < MAX_IMPACTS_PER_TICK && remaining > 0; count += 1) {
    const to = { x: point.x + velocity.x * remaining, z: point.z + velocity.z * remaining };
    const hit = findImpact(environment, point, to, Math.hypot(velocity.x, velocity.z));
    if (hit === null) return { point: to, velocity };

    point = {
      x: point.x + (to.x - point.x) * hit.fraction,
      z: point.z + (to.z - point.z) * hit.fraction,
    };
    if (hit.kind === 'boundary') {
      events.push({ type: 'boundary-crossed', tick });
      return { point, velocity: zeroVelocity, end: 'boundary' };
    }
    if (hit.kind === 'cup') {
      events.push({ type: 'ball-holed', tick });
      return { point: environment.cup.positionM, velocity: zeroVelocity, end: 'holed' };
    }

    const obstacle = hit.obstacle;
    const dx = point.x - obstacle.centerM.x;
    const dz = point.z - obstacle.centerM.z;
    const normalLength = Math.hypot(dx, dz);
    if (normalLength === 0) {
      throw new RangeError('공의 이동 경로가 장애물 중심 안에서 시작했습니다.');
    }
    const nx = dx / normalLength;
    const nz = dz / normalLength;
    const normalSpeed = velocity.x * nx + velocity.z * nz;
    const bounce = (1 + OBSTACLE_RESTITUTION) * Math.min(0, normalSpeed);
    velocity = { x: velocity.x - bounce * nx, z: velocity.z - bounce * nz };
    const distanceFromCenter = obstacle.radiusM + BALL_RADIUS_M + CONTACT_OFFSET_M;
    point = {
      x: obstacle.centerM.x + nx * distanceFromCenter,
      z: obstacle.centerM.z + nz * distanceFromCenter,
    };
    events.push({ type: 'ball-collision', tick, objectId: obstacle.id });
    remaining *= 1 - hit.fraction;
  }
  return { point, velocity };
}

/** 검증된 코스 질의에 대해 지면 샷 한 번을 고정 시간 간격으로 계산한다. */
export function simulateGroundShot(
  environment: GroundShotEnvironment,
  initialBall: BallState,
  shot: ShotInput,
): GroundShotResult {
  if (
    shot.holeId !== environment.holeId ||
    initialBall.phase !== 'at-rest' ||
    ![initialBall.positionM.x, initialBall.positionM.y, initialBall.positionM.z, shot.headingRad, shot.power].every(Number.isFinite) ||
    shot.power < 0 ||
    shot.power > 1
  ) {
    throw new RangeError('현재 홀에서 정지한 공과 유효한 샷 입력이 필요합니다.');
  }

  const physicsEvents: PhysicsEvent[] = [];
  let point: GroundPoint = initialBall.positionM;
  let ground = groundAt(environment, point);
  const launchSpeed = shot.power * (shot.mode === 'putt' ? 3 : 12.5);
  let velocity: GroundPoint = {
    x: Math.sin(shot.headingRad) * launchSpeed,
    z: -Math.cos(shot.headingRad) * launchSpeed,
  };
  let ball: BallState = launchSpeed === 0 ? initialBall : {
    positionM: { x: point.x, y: ground.heightM + BALL_RADIUS_M, z: point.z },
    velocityMps: { ...velocity, y: 0 },
    phase: 'in-motion',
  };
  const frames = [ball];
  let endReason: GroundShotResult['endReason'] = 'time-limit';
  if (launchSpeed === 0) {
    return { shotId: shot.shotId, ball, elapsedTicks: 0,
      physicsEvents: [{ type: 'ball-stopped', tick: 0 }], endReason: 'stopped', frames };
  }

  for (let tick = 1; tick <= MAX_TICKS && endReason === 'time-limit'; tick += 1) {
    velocity = rollingVelocity(velocity, ground);
    const next = advance(environment, point, velocity, tick, physicsEvents);
    velocity = next.velocity;
    point = next.point;

    const nextGround = groundAt(environment, point);
    if (nextGround.surface !== ground.surface) {
      physicsEvents.push({ type: 'surface-changed', tick, surface: nextGround.surface });
    }
    const stopped = next.end === undefined && Math.hypot(velocity.x, velocity.z) <= STOP_SPEED_MPS;
    if (stopped) physicsEvents.push({ type: 'ball-stopped', tick });
    if (next.end !== undefined) endReason = next.end;
    else if (stopped) endReason = 'stopped';

    const positionM = next.end === 'holed'
      ? environment.cup.positionM
      : { x: point.x, y: nextGround.heightM + BALL_RADIUS_M, z: point.z };
    const phase = next.end === 'holed' ? 'holed' : endReason === 'time-limit' ? 'in-motion' : 'at-rest';
    ball = {
      positionM,
      velocityMps: phase === 'in-motion'
        ? { ...velocity, y: (nextGround.heightM - ground.heightM) / STEP_SECONDS }
        : zeroVelocity,
      phase,
    };
    frames.push(ball);
    ground = nextGround;
  }

  return { shotId: shot.shotId, ball, elapsedTicks: frames.length - 1, physicsEvents, endReason, frames };
}
