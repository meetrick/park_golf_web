import { describe, expect, it } from 'vitest';
import { sampleHeightGridAt, sampleSurfaceAt } from '@park-golf/course-engine';
import { ballStateAt, sampleTerrainHeight } from '../src/courseScene';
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

  it('티·컵 고도가 sampleHeightGridAt·메시와 맞는다', () => {
    const hole = createDemoHole();
    expect(hole.teeM.y).toBeCloseTo(sampleHeightGridAt(hole.terrain, hole.teeM), 9);
    expect(hole.cup.positionM.y).toBeCloseTo(
      sampleHeightGridAt(hole.terrain, hole.cup.positionM),
      9,
    );
    expect(sampleTerrainHeight(hole, hole.teeM.x, hole.teeM.z)).toBeCloseTo(hole.teeM.y, 9);
    expect(
      sampleTerrainHeight(hole, hole.cup.positionM.x, hole.cup.positionM.z),
    ).toBeCloseTo(hole.cup.positionM.y, 9);

    const mesh = createTerrainMeshFromHeightGrid(hole.terrain, { hole });
    const positions = mesh.geometry.getAttribute('position');
    const teeCol = Math.round((hole.teeM.x - hole.terrain.originM.x) / hole.terrain.spacingM);
    const teeRow = Math.round((hole.teeM.z - hole.terrain.originM.z) / hole.terrain.spacingM);
    const teeIndex = teeRow * hole.terrain.columns + teeCol;
    // PlaneGeometry 정점 y는 Float32라 격자 원본과 미세 오차가 날 수 있다.
    expect(positions.getY(teeIndex)).toBeCloseTo(
      hole.terrain.heightsM[teeIndex] ?? Number.NaN,
      5,
    );
    disposeObject3D(mesh);
  });

  it('표면 구역은 뒤 정의가 우선한다', () => {
    const hole = createDemoHole();
    expect(sampleSurfaceAt(hole, { x: 0, z: -2 })).toBe('tee');
    expect(sampleSurfaceAt(hole, { x: 0, z: -20 })).toBe('fairway');
    expect(sampleSurfaceAt(hole, { x: 8, z: -34 })).toBe('sand');
    expect(sampleSurfaceAt(hole, { x: 0, z: -48 })).toBe('green');
    expect(sampleSurfaceAt(hole, { x: 14, z: -20 })).toBe('rough');
  });

  it('지형 메시에 정점 색을 입힌다', () => {
    const hole = createDemoHole();
    const mesh = createTerrainMeshFromHeightGrid(hole.terrain, {
      hole,
      surface: hole.defaultSurface,
    });
    expect(mesh.geometry.getAttribute('position').count).toBe(
      hole.terrain.columns * hole.terrain.rows,
    );
    expect(mesh.geometry.getAttribute('color')?.count).toBe(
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
