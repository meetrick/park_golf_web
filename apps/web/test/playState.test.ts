import { describe, expect, it } from 'vitest';
import { createDemoHole } from '@park-golf/renderer';
import {
  beginShot,
  createInitialPlayState,
  finishShot,
  rotateHeading,
} from '../src/playState';

describe('apps/web 플레이 조작 상태', () => {
  const hole = createDemoHole();

  it('준비 상태에서만 샷을 시작하고 입력을 잠근다', () => {
    const ready = createInitialPlayState(hole);
    const resolution = beginShot(ready);
    expect(resolution).not.toBeNull();
    expect(resolution!.next.inputLocked).toBe(true);
    expect(resolution!.next.phase).toBe('moving');
    expect(beginShot(resolution!.next)).toBeNull();
  });

  it('중복 beginShot은 null을 반환한다', () => {
    const ready = createInitialPlayState(hole);
    const first = beginShot(ready);
    expect(first).not.toBeNull();
    expect(beginShot(first!.next)).toBeNull();
  });

  it('착지 후 준비 또는 홀인으로 전환하고 잠금을 갱신한다', () => {
    const ready = createInitialPlayState(hole);
    const aimed = { ...ready, power: 0.95 };
    const resolution = beginShot(aimed);
    expect(resolution).not.toBeNull();
    const finished = finishShot(resolution!.next, resolution!.landing, hole);
    expect(['ready', 'holed']).toContain(finished.phase);
    expect(finished.strokes).toBe(1);
    if (finished.phase === 'ready') {
      expect(finished.inputLocked).toBe(false);
    }
  });

  it('방향 회전이 정규화된다', () => {
    expect(rotateHeading(0, -0.1)).toBeGreaterThan(6);
    expect(rotateHeading(6.2, 0.2)).toBeLessThan(1);
  });
});
