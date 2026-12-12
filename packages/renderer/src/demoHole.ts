import type { CourseDefinition, HoleDefinition } from '@park-golf/contracts';
import { createPracticeHeightGrid } from './terrain';

/** 가상 연습 홀. 계약 타입을 만족하는 렌더 검증용 데이터다. */
export function createDemoHole(): HoleDefinition {
  return {
    id: 'demo-hole-1',
    par: 3,
    teeM: { x: 0, y: 0.043, z: -2 },
    cup: { positionM: { x: 0, y: 0, z: -46 }, radiusM: 0.1 },
    terrain: createPracticeHeightGrid(),
    defaultSurface: 'fairway',
    surfaceZones: [],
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
