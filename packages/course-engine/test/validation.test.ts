import type { CourseDefinition } from '@park-golf/contracts';
import { describe, expect, it } from 'vitest';
import { parseCourseJson, sampleSurfaceAt, validateCourse } from '../src';

function createValidCourse(): CourseDefinition {
  return {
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
        surfaceZones: [
          {
            kind: 'green',
            boundaryM: [
              { x: 2, z: 2 },
              { x: 8, z: 2 },
              { x: 8, z: 8 },
              { x: 2, z: 8 },
            ],
          },
        ],
        inBoundsM: [
          { x: 0, z: 0 },
          { x: 10, z: 0 },
          { x: 10, z: 50 },
          { x: 0, z: 50 },
        ],
      },
    ],
  };
}

describe('코스 스키마 런타임 검증', () => {
  it('정상 가상 홀 데이터를 통과시키고 오류 없이 반환한다', () => {
    const result = validateCourse(createValidCourse());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.course.ref.id).toBe('practice');
      expect(result.issues).toHaveLength(0);
    }
  });

  it('정상 JSON 문자열을 파싱·검증하고 깨진 JSON은 오류 위치를 반환한다', () => {
    const valid = parseCourseJson(JSON.stringify(createValidCourse()));
    expect(valid.ok).toBe(true);

    const invalid = parseCourseJson('{ broken json');
    expect(invalid.ok).toBe(false);
    expect(invalid.issues[0]?.code).toBe('INVALID_JSON');
    expect(invalid.issues[0]?.path).toBe('$');
  });

  it('버전, 필수 필드, 재현 표기, 중복 홀 ID 오류와 정확한 경로를 반환한다', () => {
    const base = createValidCourse();
    const broken = {
      ...base,
      schemaVersion: 2,
      ref: { id: '   ', version: '' },
      name: '',
      reconstruction: 'unknown',
      holes: [base.holes[0], base.holes[0]],
    };

    const result = validateCourse(broken);
    expect(result.ok).toBe(false);
    const pathsAndCodes = result.issues.map((i) => `${i.path}:${i.code}`);
    expect(pathsAndCodes).toContain('$.schemaVersion:UNSUPPORTED_SCHEMA_VERSION');
    expect(pathsAndCodes).toContain('$.ref.id:INVALID_COURSE_ID');
    expect(pathsAndCodes).toContain('$.ref.version:INVALID_COURSE_VERSION');
    expect(pathsAndCodes).toContain('$.name:INVALID_COURSE_NAME');
    expect(pathsAndCodes).toContain('$.reconstruction:INVALID_RECONSTRUCTION');
    expect(pathsAndCodes).toContain('$.holes[1].id:DUPLICATE_HOLE_ID');
  });

  it('유한하지 않은 수치(NaN, Infinity)와 격자 크기 불일치를 검출한다', () => {
    const base = createValidCourse();
    const hole = base.holes[0]!;
    const broken = {
      ...base,
      holes: [
        {
          ...hole,
          par: 3.5,
          teeM: { x: Number.NaN, y: 0, z: 45 },
          cup: { positionM: { x: 5, y: Number.POSITIVE_INFINITY, z: 5 }, radiusM: 0 },
          terrain: {
            originM: { x: 0, z: 0 },
            spacingM: -5,
            columns: 2,
            rows: 2,
            heightsM: [0, Number.NaN, 0],
          },
        },
      ],
    };

    const result = validateCourse(broken);
    expect(result.ok).toBe(false);
    const pathsAndCodes = result.issues.map((i) => `${i.path}:${i.code}`);
    expect(pathsAndCodes).toContain('$.holes[0].par:INVALID_PAR');
    expect(pathsAndCodes).toContain('$.holes[0].teeM.x:NON_FINITE_NUMBER');
    expect(pathsAndCodes).toContain('$.holes[0].cup.positionM.y:NON_FINITE_NUMBER');
    expect(pathsAndCodes).toContain('$.holes[0].cup.radiusM:INVALID_CUP_RADIUS');
    expect(pathsAndCodes).toContain('$.holes[0].terrain.spacingM:INVALID_GRID_SPACING');
    expect(pathsAndCodes).toContain('$.holes[0].terrain.heightsM:HEIGHTS_LENGTH_MISMATCH');
    expect(pathsAndCodes).toContain('$.holes[0].terrain.heightsM[1]:NON_FINITE_NUMBER');
  });

  it('자기교차 다각형, 넓이 0 다각형, 지형 범위 이탈 경계를 검출한다', () => {
    const base = createValidCourse();
    const hole = base.holes[0]!;

    const selfIntersecting = {
      ...base,
      holes: [
        {
          ...hole,
          inBoundsM: [
            { x: 0, z: 0 },
            { x: 10, z: 50 },
            { x: 10, z: 0 },
            { x: 0, z: 50 },
          ],
          surfaceZones: [
            {
              kind: 'sand' as const,
              boundaryM: [
                { x: 1, z: 1 },
                { x: 2, z: 2 },
                { x: 3, z: 3 },
              ],
            },
          ],
        },
      ],
    };
    const r1 = validateCourse(selfIntersecting);
    expect(r1.ok).toBe(false);
    expect(r1.issues.map((i) => `${i.path}:${i.code}`)).toContain(
      '$.holes[0].inBoundsM:SELF_INTERSECTING_POLYGON',
    );
    expect(r1.issues.map((i) => `${i.path}:${i.code}`)).toContain(
      '$.holes[0].surfaceZones[0].boundaryM:DEGENERATE_POLYGON',
    );

    const outOfTerrain = {
      ...base,
      holes: [
        {
          ...hole,
          inBoundsM: [
            { x: 0, z: 0 },
            { x: 60, z: 0 },
            { x: 60, z: 50 },
            { x: 0, z: 50 },
          ],
        },
      ],
    };
    const r2 = validateCourse(outOfTerrain);
    expect(r2.ok).toBe(false);
    expect(r2.issues.map((i) => `${i.path}:${i.code}`)).toContain(
      '$.holes[0].inBoundsM[1]:IN_BOUNDS_OUTSIDE_TERRAIN',
    );
  });

  it('티·컵의 경계 이탈, 컵 반지름 돌출, 워터해저드 위 배치를 검출한다', () => {
    const base = createValidCourse();
    const hole = base.holes[0]!;

    const badPlacement = {
      ...base,
      holes: [
        {
          ...hole,
          teeM: { x: 15, y: 0, z: 45 },
          cup: { positionM: { x: 0.05, y: 0, z: 5 }, radiusM: 0.1 },
        },
      ],
    };
    const r1 = validateCourse(badPlacement);
    expect(r1.ok).toBe(false);
    expect(r1.issues.map((i) => `${i.path}:${i.code}`)).toContain('$.holes[0].teeM:TEE_OUT_OF_BOUNDS');
    expect(r1.issues.map((i) => `${i.path}:${i.code}`)).toContain('$.holes[0].cup:CUP_RIM_OUT_OF_BOUNDS');

    const onWater = {
      ...base,
      holes: [
        {
          ...hole,
          surfaceZones: [
            {
              kind: 'water' as const,
              boundaryM: [
                { x: 1, z: 1 },
                { x: 9, z: 1 },
                { x: 9, z: 9 },
                { x: 1, z: 9 },
              ],
            },
          ],
        },
      ],
    };
    const r2 = validateCourse(onWater);
    expect(r2.ok).toBe(false);
    expect(r2.issues.map((i) => `${i.path}:${i.code}`)).toContain('$.holes[0].cup.positionM:CUP_ON_WATER');
  });

  it('겹치는 표면 영역은 뒤에 정의된 영역을 우선 적용한다', () => {
    const base = createValidCourse();
    const hole = {
      ...base.holes[0]!,
      surfaceZones: [
        {
          kind: 'rough' as const,
          boundaryM: [
            { x: 1, z: 1 },
            { x: 9, z: 1 },
            { x: 9, z: 9 },
            { x: 1, z: 9 },
          ],
        },
        {
          kind: 'green' as const,
          boundaryM: [
            { x: 3, z: 3 },
            { x: 7, z: 3 },
            { x: 7, z: 7 },
            { x: 3, z: 7 },
          ],
        },
      ],
    };

    expect(sampleSurfaceAt(hole, { x: 5, z: 5 })).toBe('green');
    expect(sampleSurfaceAt(hole, { x: 2, z: 2 })).toBe('rough');
    expect(sampleSurfaceAt(hole, { x: 5, z: 30 })).toBe('fairway');
  });

  it('지형 격자 계산 범위 및 Float32 오버플로(spacingM·원점 합·고도)를 terrain 경로 오류로 차단한다', () => {
    const base = createValidCourse();
    const hole = base.holes[0]!;

    // 3×2 격자에 spacingM = Number.MAX_VALUE: spacingM × (columns - 1) 무한대 오버플로 회귀 테스트
    const maxSpacing = {
      ...base,
      holes: [
        {
          ...hole,
          terrain: {
            originM: { x: 0, z: 0 },
            spacingM: Number.MAX_VALUE,
            columns: 3,
            rows: 2,
            heightsM: [0, 0, 0, 0, 0, 0],
          },
        },
      ],
    };
    const r1 = validateCourse(maxSpacing);
    expect(r1.ok).toBe(false);
    expect(r1.issues.map((i) => `${i.path}:${i.code}`)).toContain(
      '$.holes[0].terrain:NON_FINITE_TERRAIN_BOUNDS',
    );

    // 개별 숫자는 Float32 범위 내이지만 originM + spacingM × (columns - 1)이 Float32를 초과하는 경우
    const float32BoundsOverflow = {
      ...base,
      holes: [
        {
          ...hole,
          terrain: {
            originM: { x: 3e38, z: 0 },
            spacingM: 1e38,
            columns: 3,
            rows: 2,
            heightsM: [0, 0, 0, 0, 0, 0],
          },
        },
      ],
    };
    const r2 = validateCourse(float32BoundsOverflow);
    expect(r2.ok).toBe(false);
    expect(r2.issues.map((i) => `${i.path}:${i.code}`)).toContain(
      '$.holes[0].terrain:NON_FINITE_TERRAIN_BOUNDS',
    );

    // 고도 값이 Float32 유한 범위를 초과하는 경우
    const float32HeightOverflow = {
      ...base,
      holes: [
        {
          ...hole,
          terrain: {
            originM: { x: 0, z: 0 },
            spacingM: 50,
            columns: 2,
            rows: 2,
            heightsM: [0, 0, 1e40, 0],
          },
        },
      ],
    };
    const r3 = validateCourse(float32HeightOverflow);
    expect(r3.ok).toBe(false);
    expect(r3.issues.map((i) => `${i.path}:${i.code}`)).toContain(
      '$.holes[0].terrain.heightsM[2]:NON_FINITE_NUMBER',
    );
  });
});
