import { describe, expect, it } from 'vitest';
import {
  createFlagstick,
  createSoftBall,
  createSoftTree,
  disposeObject3D,
  estimateGeometryVertices,
  proceduralAssetCatalog,
} from '../src/proceduralAssets';

describe('절차적 로우폴리 에셋', () => {
  it('카탈로그에 공·깃발·나무가 있다', () => {
    const ids = proceduralAssetCatalog.map((item) => item.id);
    expect(ids).toEqual(expect.arrayContaining(['soft-ball', 'flagstick', 'soft-tree']));
  });

  it('공 메시 정점 수가 모바일에서도 가벼운 범위다', () => {
    const ball = createSoftBall();
    const count = estimateGeometryVertices(ball.geometry);
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(500);
    disposeObject3D(ball);
  });

  it('깃발 그룹에 cup/pole/flag 자식이 있다', () => {
    const flag = createFlagstick();
    expect(flag.getObjectByName('cup')).toBeTruthy();
    expect(flag.getObjectByName('pole')).toBeTruthy();
    expect(flag.getObjectByName('flag')).toBeTruthy();
    disposeObject3D(flag);
  });

  it('나무 그룹을 생성하고 해제할 수 있다', () => {
    const tree = createSoftTree();
    expect(tree.children.length).toBeGreaterThanOrEqual(2);
    disposeObject3D(tree);
  });
});
