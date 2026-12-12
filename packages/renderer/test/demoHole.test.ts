import { describe, expect, it } from 'vitest';
import { ballStateAt } from '../src/courseScene';
import { createDemoCourse, createDemoHole } from '../src/demoHole';
import { disposeObject3D } from '../src/proceduralAssets';
import { createTerrainMeshFromHeightGrid } from '../src/terrain';

describe('데모 홀 렌더 데이터', () => {
  it('계약 CourseDefinition 형태를 만족한다', () => {
    const course = createDemoCourse();
    expect(course.schemaVersion).toBe(1);
    expect(course.reconstruction).toBe('fictional');
    expect(course.holes).toHaveLength(1);
    expect(course.holes[0]?.id).toBe('demo-hole-1');
  });

  it('티에서 컵이 -Z 전방 방향이다', () => {
    const hole = createDemoHole();
    expect(hole.cup.positionM.z).toBeLessThan(hole.teeM.z);
  });

  it('지형 메시를 생성·해제할 수 있다', () => {
    const hole = createDemoHole();
    const mesh = createTerrainMeshFromHeightGrid(hole.terrain, {
      surface: hole.defaultSurface,
    });
    expect(mesh.geometry.getAttribute('position').count).toBe(
      hole.terrain.columns * hole.terrain.rows,
    );
    disposeObject3D(mesh);
  });

  it('공 상태 헬퍼가 정지 상태를 만든다', () => {
    const hole = createDemoHole();
    const ball = ballStateAt(hole.teeM);
    expect(ball.phase).toBe('at-rest');
    expect(ball.positionM).toEqual(hole.teeM);
  });
});
