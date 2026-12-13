import { describe, expect, it } from 'vitest';
import {
  CHARACTER_STANCE_BACK_M,
  CHARACTER_STANCE_SIDE_M,
  stanceBesideBall,
  stanceBesideTee,
} from '../src/characterStance';

describe('캐릭터 볼 옆 스탠스', () => {
  it('heading 0(-Z 전방)에서 볼의 뒤·왼쪽에 선다', () => {
    const ball = { x: 10, z: -20 };
    const stance = stanceBesideBall(ball, 0);
    expect(stance.x).toBeCloseTo(ball.x - CHARACTER_STANCE_SIDE_M, 8);
    expect(stance.z).toBeCloseTo(ball.z + CHARACTER_STANCE_BACK_M, 8);
  });

  it('조준이 바뀌면 스탠스도 볼을 중심으로 회전한다', () => {
    const ball = { x: 0, z: 0 };
    const east = stanceBesideBall(ball, Math.PI / 2);
    expect(east.x).toBeCloseTo(-CHARACTER_STANCE_BACK_M, 8);
    expect(east.z).toBeCloseTo(-CHARACTER_STANCE_SIDE_M, 8);
  });

  it('티 스탠스는 같은 오프셋 규칙을 쓴다', () => {
    const tee = { x: 1, z: -2 };
    expect(stanceBesideTee(tee, 0)).toEqual(stanceBesideBall(tee, 0));
  });
});
