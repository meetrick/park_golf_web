import type { BallState, ShotInput } from '@park-golf/contracts';
import { describe, expect, it } from 'vitest';
import { simulateGroundShot, TICKS_PER_SECOND } from '../src';
import type { GroundShotEnvironment } from '../src';

const start: BallState = {
  positionM: { x: 0, y: 0.03, z: 0 },
  velocityMps: { x: 0, y: 0, z: 0 },
  phase: 'at-rest',
};

const shot: ShotInput = {
  shotId: 'shot-1',
  playerId: 'player-1',
  holeId: 'hole-1',
  mode: 'stroke',
  headingRad: Math.PI / 2,
  power: 0.5,
};

const flat: GroundShotEnvironment = {
  holeId: 'hole-1',
  cup: { positionM: { x: 20, y: 0, z: 20 }, radiusM: 0.1 },
  sampleGround: () => ({ heightM: 0, gradient: { x: 0, z: 0 }, surface: 'fairway' }),
  firstExitFraction: () => null,
};

describe('첫 홀 지면 샷', () => {
  it('기본 방향은 -Z이고 강한 샷은 평지에서 더 멀리 구른다', () => {
    const light = simulateGroundShot(flat, start, { ...shot, headingRad: 0, power: 0.3 });
    const strong = simulateGroundShot(flat, start, { ...shot, headingRad: 0, power: 0.6 });
    expect(strong.ball.positionM.x).toBe(0);
    expect(strong.ball.positionM.z).toBeLessThan(light.ball.positionM.z);
    expect(strong.endReason).toBe('stopped');
    expect(strong.ball.phase).toBe('at-rest');
    expect(strong.physicsEvents.at(-1)).toEqual({ type: 'ball-stopped', tick: strong.elapsedTicks });
    expect(strong.frames).toHaveLength(strong.elapsedTicks + 1);
  });

  it('표면 전환 이벤트를 기록하고 모래에서 더 빨리 멈춘다', () => {
    const sand: GroundShotEnvironment = {
      ...flat,
      sampleGround: ({ x }) => ({
        heightM: 0,
        gradient: { x: 0, z: 0 },
        surface: x < 2 ? 'fairway' : 'sand',
      }),
    };
    const result = simulateGroundShot(sand, start, shot);
    expect(result.physicsEvents.filter((event) => event.type === 'surface-changed')).toEqual([
      { type: 'surface-changed', tick: expect.any(Number), surface: 'sand' },
    ]);
    expect(result.ball.positionM.x).toBeLessThan(simulateGroundShot(flat, start, shot).ball.positionM.x);
  });

  it('오르막에서 구름 거리가 줄고 내리막에서 늘어난다', () => {
    const slope: GroundShotEnvironment = {
      ...flat,
      sampleGround: ({ x }) => ({
        heightM: x * 0.03,
        gradient: { x: 0.03, z: 0 },
        surface: 'fairway',
      }),
    };
    const level = simulateGroundShot(flat, start, shot).ball.positionM.x;
    const uphill = simulateGroundShot(slope, start, shot).ball.positionM;
    const downhill = simulateGroundShot(slope, start, { ...shot, headingRad: -Math.PI / 2 }).ball.positionM;
    expect(uphill.x).toBeLessThan(level);
    expect(uphill.y).toBeGreaterThan(0.03);
    expect(-downhill.x).toBeGreaterThan(level);
    expect(downhill.y).toBeLessThan(0.03);
  });

  it('한 tick에 장애물 중심을 지나칠 만큼 빠른 샷도 충돌시킨다', () => {
    const environment: GroundShotEnvironment = {
      ...flat,
      obstacles: [{ id: 'stake', centerM: { x: 0.12, z: 0 }, radiusM: 0.02 }],
    };
    const result = simulateGroundShot(environment, start, { ...shot, power: 1 });
    expect(result.physicsEvents[0]).toEqual({ type: 'ball-collision', tick: 1, objectId: 'stake' });
    expect(result.frames[1]?.velocityMps.x).toBeLessThan(0);
  });

  it('기준 속도 이하의 공이 컵에 진입하면 포착하고 빠른 공은 통과시킨다', () => {
    const environment: GroundShotEnvironment = {
      ...flat,
      cup: { positionM: { x: 0.12, y: 0, z: 0 }, radiusM: 0.1 },
    };
    const result = simulateGroundShot(environment, start, { ...shot, mode: 'putt', power: 0.25 });
    expect(result.endReason).toBe('holed');
    expect(result.ball).toEqual({ ...start, positionM: environment.cup.positionM, phase: 'holed' });
    expect(result.physicsEvents.at(-1)).toEqual({ type: 'ball-holed', tick: result.elapsedTicks });
    const fast = simulateGroundShot(environment, start, { ...shot, power: 1 });
    expect(fast.endReason).toBe('stopped');
    expect(fast.frames[1]?.positionM.x).toBeGreaterThan(0.19);
    expect(fast.physicsEvents.some((event) => event.type === 'ball-holed')).toBe(false);
  });

  it('경계 접점에서 물리 샷을 종료하고 접점 좌표를 보존한다', () => {
    const edge = 2;
    const environment: GroundShotEnvironment = {
      ...flat,
      firstExitFraction: (from, to) => to.x > edge ? (edge - from.x) / (to.x - from.x) : null,
    };
    const result = simulateGroundShot(environment, start, shot);
    expect(result.endReason).toBe('boundary');
    expect(result.ball.positionM.x).toBeCloseTo(edge, 10);
    expect(result.physicsEvents.at(-1)).toEqual({ type: 'boundary-crossed', tick: result.elapsedTicks });
  });

  it('같은 입력과 환경에서 프레임 및 이벤트를 그대로 재현한다', () => {
    expect(simulateGroundShot(flat, start, shot)).toStrictEqual(simulateGroundShot(flat, start, shot));
  });

  it('20초 내에 정지하지 않은 샷은 제한 시간 만료로 반환한다', () => {
    const steep: GroundShotEnvironment = {
      ...flat,
      sampleGround: ({ x }) => ({ heightM: -x, gradient: { x: -1, z: 0 }, surface: 'green' }),
    };
    const result = simulateGroundShot(steep, start, shot);
    expect(result.endReason).toBe('time-limit');
    expect(result.ball.phase).toBe('in-motion');
    expect(result.elapsedTicks).toBe(20 * TICKS_PER_SECOND);
  });

  it('세기 0은 이동하지 않고 잘못된 세기나 홀 입력은 거부한다', () => {
    const idle = simulateGroundShot(flat, start, { ...shot, power: 0 });
    expect(idle.ball).toEqual(start);
    expect(idle.elapsedTicks).toBe(0);
    expect(() => simulateGroundShot(flat, start, { ...shot, power: Number.NaN })).toThrow(RangeError);
    expect(() => simulateGroundShot(flat, start, { ...shot, holeId: 'other' })).toThrow(RangeError);
  });
});
