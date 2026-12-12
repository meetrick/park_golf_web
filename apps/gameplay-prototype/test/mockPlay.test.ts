import { describe, expect, it } from 'vitest';
import {
  beginShot,
  createInitialPlayState,
  finishShot,
  projectShotLanding,
  rotateHeading,
} from '../src/mockPlay';

describe('모의 샷 흐름', () => {
  it('준비 상태에서만 샷을 시작할 수 있다', () => {
    const ready = createInitialPlayState();
    expect(beginShot(ready)).not.toBeNull();

    const moving = beginShot(ready);
    expect(moving).not.toBeNull();
    expect(beginShot(moving!.next)).toBeNull();
  });

  it('전방 샷은 -Z 방향으로 착지한다', () => {
    const state = createInitialPlayState();
    const landing = projectShotLanding(state.ball, 0, 0.5);
    expect(landing.z).toBeLessThan(state.ball.z);
    expect(Math.abs(landing.x - state.ball.x)).toBeLessThan(0.001);
  });

  it('착지 후 준비 상태 또는 홀인으로 전환한다', () => {
    const state = createInitialPlayState();
    const aimed = { ...state, power: 0.9, headingRad: 0 };
    const resolution = beginShot(aimed);
    expect(resolution).not.toBeNull();
    const finished = finishShot(resolution!.next, resolution!.landing);
    expect(['ready', 'holed']).toContain(finished.phase);
    expect(finished.strokes).toBe(1);
  });

  it('방향 회전이 0~2π 범위로 정규화된다', () => {
    expect(rotateHeading(0, -0.1)).toBeGreaterThan(6);
    expect(rotateHeading(6.2, 0.2)).toBeLessThan(1);
  });
});
