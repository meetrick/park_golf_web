import { describe, expect, it } from 'vitest';
import { sampleHeightGridAt, validateCourse } from '@park-golf/course-engine';
import {
  addRectangularSurfaceZone,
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
    const raised = updateTerrainCellHeight(moved, 0, 2, 2, 0.6);

    const validation = validateCourse(raised);
    expect(validation.ok).toBe(true);
    const hole = raised.holes[0]!;
    expect(hole.teeM.y).toBeCloseTo(sampleHeightGridAt(hole.terrain, hole.teeM), 4);
    expect(hole.cup.positionM.y).toBeCloseTo(sampleHeightGridAt(hole.terrain, hole.cup.positionM), 4);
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
