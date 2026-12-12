import { readFileSync } from 'node:fs';
import type { HeightGrid, HoleDefinition } from '@park-golf/contracts';
import { parseCourseJson, sampleHeightGridAt } from '@park-golf/course-engine';
import { describe, expect, it } from 'vitest';
import { createGroundShotEnvironment, sampleHeightGrid, simulateGroundShot } from '../src';

const terrain: HeightGrid = {
  originM: { x: 0, z: 0 },
  spacingM: 2,
  columns: 2,
  rows: 2,
  heightsM: [0, 2, 4, 8],
};

describe('코스 지형 어댑터', () => {
  it('렌더러와 같은 셀 대각선을 사용해 두 삼각형의 높이와 경사를 계산한다', () => {
    expect(sampleHeightGrid(terrain, { x: 0.5, z: 0.5 })).toEqual({
      heightM: 1.5,
      gradient: { x: 1, z: 2 },
    });
    expect(sampleHeightGrid(terrain, { x: 1.5, z: 1.5 })).toEqual({
      heightM: 5.5,
      gradient: { x: 2, z: 3 },
    });
    expect(sampleHeightGrid(terrain, { x: 2, z: 2 }).heightM).toBe(8);
    const outside = { x: -1, z: 3 };
    expect(sampleHeightGrid(terrain, outside)).toEqual({
      heightM: 4,
      gradient: { x: 1, z: 2 },
    });
    expect(sampleHeightGridAt(terrain, outside)).toBe(4);
  });

  it('오목한 경기 경계를 벗어났다 돌아오는 샷의 첫 이탈 지점을 찾는다', () => {
    const hole: HoleDefinition = {
      id: 'notch',
      par: 3,
      teeM: { x: 1, y: 0, z: 5 },
      cup: { positionM: { x: 7, y: 0, z: 5 }, radiusM: 0.1 },
      terrain: { ...terrain, spacingM: 8, heightsM: [0, 0, 0, 0] },
      defaultSurface: 'fairway',
      surfaceZones: [],
      inBoundsM: [
        { x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 8 }, { x: 6, z: 8 },
        { x: 6, z: 3 }, { x: 2, z: 3 }, { x: 2, z: 8 }, { x: 0, z: 8 },
      ],
    };
    const { firstExitFraction } = createGroundShotEnvironment(hole);
    expect(firstExitFraction({ x: 1, z: 5 }, { x: 7, z: 5 })).toBeCloseTo(1 / 6, 10);
    expect(firstExitFraction({ x: 0, z: 5 }, { x: -1, z: 5 })).toBe(0);
    expect(firstExitFraction({ x: 1, z: 0 }, { x: 7, z: 0 })).toBeNull();
  });

  it('병합된 가상 연습 홀을 읽어 지표 높이의 컵에 공을 포착한다', () => {
    const file = new URL('../../../content/courses/practice-1hole.json', import.meta.url);
    const course = parseCourseJson(readFileSync(file, 'utf8'));
    if (!course.ok) throw new Error(JSON.stringify(course.issues));
    const hole = course.course.holes[0]!;
    const environment = createGroundShotEnvironment(hole);
    expect(environment.sampleGround(hole.teeM).surface).toBe('tee');
    expect(environment.sampleGround(hole.cup.positionM).surface).toBe('green');
    expect(environment.cup.positionM.y).toBeCloseTo(0.175, 10);

    const start = { x: 0, z: -49.86 };
    const result = simulateGroundShot(environment, {
      positionM: { ...start, y: environment.sampleGround(start).heightM + 0.03 },
      velocityMps: { x: 0, y: 0, z: 0 },
      phase: 'at-rest',
    }, {
      shotId: 'practice-putt',
      playerId: 'player-1',
      holeId: hole.id,
      mode: 'putt',
      headingRad: 0,
      power: 0.24,
    });
    expect(result.endReason).toBe('holed');
    expect(result.ball.positionM).toEqual(environment.cup.positionM);
  });
});
