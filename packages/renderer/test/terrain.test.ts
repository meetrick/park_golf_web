import { describe, expect, it } from 'vitest';
import { disposeObject3D } from '../src/proceduralAssets';
import { createPracticeHeightGrid, createTerrainMeshFromHeightGrid } from '../src/terrain';

describe('HeightGrid 지형 메시', () => {
  it('연습 격자로 메시를 만들고 정점 수가 격자 크기와 같다', () => {
    const grid = createPracticeHeightGrid();
    const mesh = createTerrainMeshFromHeightGrid(grid);
    const position = mesh.geometry.getAttribute('position');
    expect(position.count).toBe(grid.columns * grid.rows);
    expect(mesh.name).toBe('height-grid-terrain');
    disposeObject3D(mesh);
  });

  it('고도 개수가 맞지 않으면 오류를 낸다', () => {
    expect(() =>
      createTerrainMeshFromHeightGrid({
        originM: { x: 0, z: 0 },
        spacingM: 1,
        columns: 2,
        rows: 2,
        heightsM: [0, 0, 0],
      }),
    ).toThrow(/heightsM/);
  });
});
