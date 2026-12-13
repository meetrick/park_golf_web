import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { distance2D, parseCourseJson, sampleHeightGridAt, sampleSurfaceAt } from '../src';

const COURSES_DIR = resolve(import.meta.dirname, '../../../content/courses');

function loadCourseJson(filename: string): string {
  return readFileSync(resolve(COURSES_DIR, filename), 'utf8');
}

describe('초기 코스 데이터 로드 및 검증 (#17)', () => {
  it('초기 가상 1홀 코스(practice-1hole.json)를 오류·경고 없이 로드한다', () => {
    const result = parseCourseJson(loadCourseJson('practice-1hole.json'));
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.issues).toHaveLength(0);
    expect(result.course.ref).toStrictEqual({ id: 'practice-1hole', version: '0.1.0' });
    expect(result.course.reconstruction).toBe('fictional');
    expect(result.course.holes).toHaveLength(1);

    const hole = result.course.holes[0]!;
    expect(hole.par).toBe(3);
    expect(distance2D(hole.teeM, hole.cup.positionM)).toBe(48);
    expect(sampleSurfaceAt(hole, hole.teeM)).toBe('tee');
    expect(sampleSurfaceAt(hole, hole.cup.positionM)).toBe('green');
    expect(hole.teeM.y).toBeCloseTo(sampleHeightGridAt(hole.terrain, hole.teeM), 9);
    expect(hole.cup.positionM.y).toBeCloseTo(
      sampleHeightGridAt(hole.terrain, hole.cup.positionM),
      9,
    );
  });

  it('송도 영감 3홀 코스(songdo-inspired-3hole.json)의 스키마, 홀 전환, 거리·티·컵 위치를 검증한다', () => {
    const result = parseCourseJson(loadCourseJson('songdo-inspired-3hole.json'));
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.issues).toHaveLength(0);
    expect(result.course.ref).toStrictEqual({
      id: 'songdo-moonlight-inspired-3hole',
      version: '0.1.0',
    });
    expect(result.course.reconstruction).toBe('inspired');
    expect(result.course.holes).toHaveLength(3);

    const expected = [
      { id: 'songdo-a-1', par: 3, distanceM: 54 },
      { id: 'songdo-a-2', par: 4, distanceM: 80 },
      { id: 'songdo-a-8', par: 5, distanceM: 130 },
    ] as const;

    let totalPar = 0;
    for (let index = 0; index < expected.length; index += 1) {
      const hole = result.course.holes[index]!;
      const target = expected[index]!;
      expect(hole.id).toBe(target.id);
      expect(hole.par).toBe(target.par);
      expect(distance2D(hole.teeM, hole.cup.positionM)).toBe(target.distanceM);
      expect(sampleSurfaceAt(hole, hole.teeM)).toBe('tee');
      expect(sampleSurfaceAt(hole, hole.cup.positionM)).toBe('green');
      expect(hole.teeM.y).toBeCloseTo(sampleHeightGridAt(hole.terrain, hole.teeM), 9);
      expect(hole.cup.positionM.y).toBeCloseTo(
        sampleHeightGridAt(hole.terrain, hole.cup.positionM),
        9,
      );
      totalPar += hole.par;
    }
    expect(totalPar).toBe(12);
  });

  it('서울 노을공원 영감 3홀 코스(noeul-inspired-3hole.json)의 스키마·거리·지형 고도 일치를 검증한다', () => {
    const result = parseCourseJson(loadCourseJson('noeul-inspired-3hole.json'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.issues).toHaveLength(0);
    expect(result.course.ref).toStrictEqual({
      id: 'seoul-noeul-inspired-3hole',
      version: '0.1.0',
    });
    expect(result.course.reconstruction).toBe('inspired');
    expect(result.course.holes).toHaveLength(3);

    const expected = [
      { id: 'noeul-1', par: 3, distanceM: 50 },
      { id: 'noeul-2', par: 4, distanceM: 72 },
      { id: 'noeul-3', par: 5, distanceM: 115 },
    ] as const;

    let totalPar = 0;
    for (let index = 0; index < expected.length; index += 1) {
      const hole = result.course.holes[index]!;
      const target = expected[index]!;
      expect(hole.id).toBe(target.id);
      expect(hole.par).toBe(target.par);
      expect(distance2D(hole.teeM, hole.cup.positionM)).toBe(target.distanceM);
      expect(sampleSurfaceAt(hole, hole.teeM)).toBe('tee');
      expect(sampleSurfaceAt(hole, hole.cup.positionM)).toBe('green');
      expect(hole.teeM.y).toBeCloseTo(sampleHeightGridAt(hole.terrain, hole.teeM), 9);
      expect(hole.cup.positionM.y).toBeCloseTo(
        sampleHeightGridAt(hole.terrain, hole.cup.positionM),
        9,
      );
      totalPar += hole.par;
    }
    expect(totalPar).toBe(12);
  });

  it('경기 가평 대성리 영감 3홀 코스(gapyeong-inspired-3hole.json)의 스키마·거리·지형 고도 일치를 검증한다', () => {
    const result = parseCourseJson(loadCourseJson('gapyeong-inspired-3hole.json'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.issues).toHaveLength(0);
    expect(result.course.ref).toStrictEqual({
      id: 'gyeonggi-gapyeong-inspired-3hole',
      version: '0.1.0',
    });
    expect(result.course.reconstruction).toBe('inspired');
    expect(result.course.holes).toHaveLength(3);

    const expected = [
      { id: 'gapyeong-1', par: 3, distanceM: 56 },
      { id: 'gapyeong-2', par: 4, distanceM: 84 },
      { id: 'gapyeong-3', par: 5, distanceM: 120 },
    ] as const;

    let totalPar = 0;
    for (let index = 0; index < expected.length; index += 1) {
      const hole = result.course.holes[index]!;
      const target = expected[index]!;
      expect(hole.id).toBe(target.id);
      expect(hole.par).toBe(target.par);
      expect(distance2D(hole.teeM, hole.cup.positionM)).toBe(target.distanceM);
      expect(sampleSurfaceAt(hole, hole.teeM)).toBe('tee');
      expect(sampleSurfaceAt(hole, hole.cup.positionM)).toBe('green');
      expect(hole.teeM.y).toBeCloseTo(sampleHeightGridAt(hole.terrain, hole.teeM), 9);
      expect(hole.cup.positionM.y).toBeCloseTo(
        sampleHeightGridAt(hole.terrain, hole.cup.positionM),
        9,
      );
      totalPar += hole.par;
    }
    expect(totalPar).toBe(12);
  });
});
