import type { CourseDefinition, HoleDefinition } from '@park-golf/contracts';
import { createPracticeHeightGrid } from './terrain';

function heightAtGrid(
  heightsM: readonly number[],
  columns: number,
  rows: number,
  spacingM: number,
  originX: number,
  originZ: number,
  x: number,
  z: number,
): number {
  if (columns < 2 || rows < 2 || spacingM <= 0) {
    return 0;
  }
  const localX = (x - originX) / spacingM;
  const localZ = (z - originZ) / spacingM;
  const col = Math.min(columns - 1, Math.max(0, Math.round(localX)));
  const row = Math.min(rows - 1, Math.max(0, Math.round(localZ)));
  return heightsM[row * columns + col] ?? 0;
}

/** 가상 연습 홀. 표면 구역은 뒤 정의가 우선한다(티·모래·그린). */
export function createDemoHole(): HoleDefinition {
  const terrain = createPracticeHeightGrid();
  const teeX = 0;
  const teeZ = -2;
  const cupX = 0;
  const cupZ = -46;
  const teeY = heightAtGrid(
    terrain.heightsM,
    terrain.columns,
    terrain.rows,
    terrain.spacingM,
    terrain.originM.x,
    terrain.originM.z,
    teeX,
    teeZ,
  );
  const cupY = heightAtGrid(
    terrain.heightsM,
    terrain.columns,
    terrain.rows,
    terrain.spacingM,
    terrain.originM.x,
    terrain.originM.z,
    cupX,
    cupZ,
  );

  return {
    id: 'demo-hole-1',
    par: 3,
    teeM: { x: teeX, y: teeY, z: teeZ },
    cup: { positionM: { x: cupX, y: cupY, z: cupZ }, radiusM: 0.1 },
    terrain,
    defaultSurface: 'rough',
    surfaceZones: [
      {
        kind: 'fairway',
        boundaryM: [
          { x: -9, z: -50 },
          { x: 9, z: -50 },
          { x: 9, z: 0 },
          { x: -9, z: 0 },
        ],
      },
      {
        kind: 'tee',
        boundaryM: [
          { x: -3, z: -4 },
          { x: 3, z: -4 },
          { x: 3, z: 0 },
          { x: -3, z: 0 },
        ],
      },
      {
        kind: 'sand',
        boundaryM: [
          { x: 6, z: -38 },
          { x: 11, z: -38 },
          { x: 11, z: -30 },
          { x: 6, z: -30 },
        ],
      },
      {
        kind: 'green',
        boundaryM: [
          { x: -6, z: -52 },
          { x: 6, z: -52 },
          { x: 6, z: -42 },
          { x: -6, z: -42 },
        ],
      },
    ],
    inBoundsM: [
      { x: -16, z: -52 },
      { x: 16, z: -52 },
      { x: 16, z: 4 },
      { x: -16, z: 4 },
    ],
  };
}

export function createDemoCourse(): CourseDefinition {
  return {
    schemaVersion: 1,
    ref: { id: 'demo-practice', version: '0.1.0' },
    name: '연습 코스',
    reconstruction: 'fictional',
    holes: [createDemoHole()],
  };
}
