import { describe, expect, it } from 'vitest';
import { sampleHeightGridAt, validateCourse } from '@park-golf/course-engine';
import {
  addRectangularSurfaceZone,
  clampTerrainCellCoords,
  createDefaultEditorCourse,
  exportCourseJson,
  importCourseJson,
  removeSurfaceZone,
  updateCourseMeta,
  updateCupPosition,
  updateHolePar,
  updateRectangularInBounds,
  updateTeePosition,
  updateTerrainCellHeight,
} from '../src/editorState';

describe('코스 편집기 MVP 상태 및 왕복 검증 (#23)', () => {
  it('정상 코스 JSON을 가져오고 편집한 뒤 내보내면 다시 검증을 통과한다', () => {
    const initial = createDefaultEditorCourse();
    const edited = updateHolePar(
      updateCourseMeta(initial, { name: '편집 테스트 코스', id: 'edited-course', version: '0.2.0' }),
      0,
      4,
    );

    const exported = exportCourseJson(edited);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    const reimported = importCourseJson(exported.json);
    expect(reimported.ok).toBe(true);
    if (!reimported.ok) return;
    expect(reimported.course.name).toBe('편집 테스트 코스');
    expect(reimported.course.ref).toEqual({ id: 'edited-course', version: '0.2.0' });
    expect(reimported.course.holes[0]?.par).toBe(4);
  });

  it('잘못된 JSON 구문과 스키마 위반 파일을 거부하고 오류 위치를 반환한다', () => {
    const malformed = importCourseJson('{ broken');
    expect(malformed.ok).toBe(false);
    expect(malformed.issues[0]?.code).toBe('INVALID_JSON');

    const invalidSchema = importCourseJson(JSON.stringify({ schemaVersion: 99, holes: [] }));
    expect(invalidSchema.ok).toBe(false);
    expect(invalidSchema.issues.map((i) => i.path)).toContain('$.schemaVersion');
    expect(invalidSchema.issues.map((i) => i.path)).toContain('$.holes');
  });

  it('티·컵 위치 및 지형 고도를 편집하면 삼각형 보간 지표 높이가 자동 동기화된다', () => {
    const initial = createDefaultEditorCourse();
    const moved = updateCupPosition(
      updateTeePosition(initial, 0, { x: 2, z: -6 }),
      0,
      { x: -2, z: -48 },
    );
    const raisedResult = updateTerrainCellHeight(moved, 0, 2, 2, 0.6);
    expect(raisedResult.ok).toBe(true);
    const raised = raisedResult.course;

    const validation = validateCourse(raised);
    expect(validation.ok).toBe(true);
    const hole = raised.holes[0]!;
    expect(hole.teeM.y).toBeCloseTo(sampleHeightGridAt(hole.terrain, hole.teeM), 4);
    expect(hole.cup.positionM.y).toBeCloseTo(sampleHeightGridAt(hole.terrain, hole.cup.positionM), 4);
  });

  it('지형 셀의 범위 초과·비정수 행/열 및 비유한 고도를 거부하고 인접 행을 손상시키지 않는다', () => {
    const initial = createDefaultEditorCourse();
    const terrain = initial.holes[0]!.terrain;
    const nextRowFirstCellBefore = terrain.heightsM[terrain.columns];

    // 열 5, 행 0 (5열 격자에서 1차원 인덱스상 다음 행 첫 셀로 넘어가는 케이스)
    const colOverflow = updateTerrainCellHeight(initial, 0, terrain.columns, 0, 1.5);
    expect(colOverflow.ok).toBe(false);
    expect(colOverflow.course).toBe(initial);
    expect(colOverflow.course.holes[0]!.terrain.heightsM[terrain.columns]).toBe(nextRowFirstCellBefore);

    // 음수·소수 행/열, 범위 초과 행, 비유한 고도 거부
    expect(updateTerrainCellHeight(initial, 0, -1, 0, 0.2).ok).toBe(false);
    expect(updateTerrainCellHeight(initial, 0, 1.5, 0, 0.2).ok).toBe(false);
    expect(updateTerrainCellHeight(initial, 0, 0, terrain.rows, 0.2).ok).toBe(false);
    expect(updateTerrainCellHeight(initial, 0, 0, 0.5, 0.2).ok).toBe(false);
    expect(updateTerrainCellHeight(initial, 0, 0, 0, Number.NaN).ok).toBe(false);
    expect(updateTerrainCellHeight(initial, 0, 0, 0, Number.POSITIVE_INFINITY).ok).toBe(false);

    // 홀 전환·코스 가져오기 시 기존 범위 초과 좌표 보정
    const clamped = clampTerrainCellCoords(initial.holes[0]!, terrain.columns + 4, terrain.rows + 3);
    expect(clamped.col).toBe(terrain.columns - 1);
    expect(clamped.row).toBe(terrain.rows - 1);
  });

  it('X와 Z 위치가 모두 다른 표면 영역을 추가한 뒤 내보내기·가져오기 왕복 시 좌표가 유지된다', () => {
    const initial = createDefaultEditorCourse();
    const customRect = { minX: 4, maxX: 11, minZ: -22, maxZ: -14 };
    const edited = addRectangularSurfaceZone(initial, 0, 'sand', customRect);

    const exported = exportCourseJson(edited);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    const reimported = importCourseJson(exported.json);
    expect(reimported.ok).toBe(true);
    if (!reimported.ok) return;

    const lastZone = reimported.course.holes[0]!.surfaceZones.at(-1);
    expect(lastZone).toEqual({
      kind: 'sand',
      boundaryM: [
        { x: 4, z: -22 },
        { x: 11, z: -22 },
        { x: 11, z: -14 },
        { x: 4, z: -14 },
      ],
    });
  });

  it('표면 영역 추가·삭제 및 경계 축소 시 실시간 검증 오류를 반환하고 내보내기를 차단한다', () => {
    const initial = createDefaultEditorCourse();
    const withBunker = addRectangularSurfaceZone(initial, 0, 'sand', {
      minX: -12,
      maxX: -6,
      minZ: -34,
      maxZ: -26,
    });
    expect(withBunker.holes[0]?.surfaceZones.length).toBe(initial.holes[0]!.surfaceZones.length + 1);
    expect(validateCourse(withBunker).ok).toBe(true);

    const removed = removeSurfaceZone(withBunker, 0, withBunker.holes[0]!.surfaceZones.length - 1);
    expect(removed.holes[0]?.surfaceZones.length).toBe(initial.holes[0]!.surfaceZones.length);

    // 경계를 축소해 티와 컵을 밖으로 밀어내면 검증 실패 및 내보내기 거부
    const invalidBounds = updateRectangularInBounds(initial, 0, {
      minX: -5,
      maxX: 5,
      minZ: -30,
      maxZ: -10,
    });
    const exported = exportCourseJson(invalidBounds);
    expect(exported.ok).toBe(false);
    expect(exported.issues.map((i) => i.code)).toContain('TEE_OUT_OF_BOUNDS');
    expect(exported.issues.map((i) => i.code)).toContain('CUP_OUT_OF_BOUNDS');
  });
});
