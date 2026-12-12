import type { GroundPoint, HeightGrid, HoleDefinition, SurfaceKind } from '@park-golf/contracts';
import { sampleSurfaceAt } from '@park-golf/course-engine';
import {
  BufferAttribute,
  Color,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import { renderPalette } from './palette';

const surfaceColors: Record<SurfaceKind, number> = {
  tee: renderPalette.tee,
  fairway: renderPalette.fairway,
  rough: renderPalette.rough,
  green: renderPalette.green,
  sand: renderPalette.sand,
  water: renderPalette.water,
};

export interface TerrainMeshOptions {
  readonly surface?: SurfaceKind;
  /** 지정하면 정점마다 표면을 샘플링해 색을 입힌다. 미지정 시 surface/default 단색. */
  readonly hole?: HoleDefinition;
  readonly receiveShadow?: boolean;
}

function heightAt(grid: HeightGrid, column: number, row: number): number {
  const index = row * grid.columns + column;
  const value = grid.heightsM[index];
  if (value === undefined) {
    throw new Error(`HeightGrid 고도 인덱스가 범위를 벗어났습니다: ${index}`);
  }
  return value;
}

function surfaceColorAt(hole: HoleDefinition | undefined, fallback: SurfaceKind, point: GroundPoint): number {
  if (!hole) {
    return surfaceColors[fallback];
  }
  return surfaceColors[sampleSurfaceAt(hole, point)];
}

/** 계약 HeightGrid를 Three.js 지형 메시로 변환한다. 행=Z, 열=X. */
export function createTerrainMeshFromHeightGrid(
  grid: HeightGrid,
  options: TerrainMeshOptions = {},
): Mesh {
  if (grid.columns < 2 || grid.rows < 2) {
    throw new Error('HeightGrid는 최소 2×2여야 합니다.');
  }
  if (grid.spacingM <= 0) {
    throw new Error('HeightGrid spacingM은 양수여야 합니다.');
  }
  if (grid.heightsM.length !== grid.columns * grid.rows) {
    throw new Error('HeightGrid heightsM 길이가 columns×rows와 일치해야 합니다.');
  }

  const width = (grid.columns - 1) * grid.spacingM;
  const depth = (grid.rows - 1) * grid.spacingM;
  const geometry = new PlaneGeometry(width, depth, grid.columns - 1, grid.rows - 1);
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.getAttribute('position');
  if (!(positions instanceof BufferAttribute)) {
    throw new Error('지형 position attribute를 읽을 수 없습니다.');
  }

  const fallbackSurface = options.surface ?? options.hole?.defaultSurface ?? 'fairway';
  const colors = new Float32Array(positions.count * 3);
  const scratch = new Color();

  for (let row = 0; row < grid.rows; row += 1) {
    for (let column = 0; column < grid.columns; column += 1) {
      const vertexIndex = row * grid.columns + column;
      const x = grid.originM.x + column * grid.spacingM;
      const z = grid.originM.z + row * grid.spacingM;
      const y = heightAt(grid, column, row);
      positions.setXYZ(vertexIndex, x, y, z);

      scratch.set(surfaceColorAt(options.hole, fallbackSurface, { x, z }));
      colors[vertexIndex * 3] = scratch.r;
      colors[vertexIndex * 3 + 1] = scratch.g;
      colors[vertexIndex * 3 + 2] = scratch.b;
    }
  }

  positions.needsUpdate = true;
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const material = new MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.02,
  });

  const mesh = new Mesh(geometry, material);
  mesh.name = 'height-grid-terrain';
  mesh.receiveShadow = options.receiveShadow ?? true;
  return mesh;
}

/** 프로토타입·테스트용 완만한 연습 홀 높이 격자. */
export function createPracticeHeightGrid(): HeightGrid {
  const columns = 9;
  const rows = 15;
  const spacingM = 4;
  const heightsM: number[] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const nx = column / (columns - 1);
      const nz = row / (rows - 1);
      const swell = Math.sin(nx * Math.PI) * Math.sin(nz * Math.PI) * 0.45;
      const greenBowl = nz < 0.22 ? -0.12 * (1 - nz / 0.22) : 0;
      heightsM.push(swell + greenBowl);
    }
  }

  return {
    originM: { x: -16, z: -52 },
    spacingM,
    columns,
    rows,
    heightsM,
  };
}
