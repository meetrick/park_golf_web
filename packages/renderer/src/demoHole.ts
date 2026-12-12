import type { CourseDefinition, HoleDefinition } from '@park-golf/contracts';
import { sampleHeightGridAt } from '@park-golf/course-engine';
import { createPracticeHeightGrid } from './terrain';

/** 가상 연습 홀. 표면 구역은 뒤 정의가 우선한다(티·모래·그린). */
export function createDemoHole(): HoleDefinition {
  const terrain = createPracticeHeightGrid();
  const teeX = 0;
  const teeZ = -2;
  const cupX = 0;
  const cupZ = -46;
  const teeY = sampleHeightGridAt(terrain, { x: teeX, z: teeZ });
  const cupY = sampleHeightGridAt(terrain, { x: cupX, z: cupZ });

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
