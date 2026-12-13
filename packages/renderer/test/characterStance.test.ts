import { describe, expect, it } from 'vitest';
import {
  CHARACTER_STANCE_BACK_M,
  CHARACTER_STANCE_LERP,
  CHARACTER_STANCE_SIDE_M,
  stanceBesideBall,
  stanceBesideTee,
  stepStancePosition,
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

describe('스탠스 보간·샷 중 고정', () => {
  const current = { x: 0, y: 1, z: 0 };
  const target = { x: 10, y: 2, z: -10 };

  it('보간 도중 샷이 시작되면(in-motion) 현재 위치를 고정한다', () => {
    const mid = stepStancePosition(current, target, {
      ballPhase: 'at-rest',
      reducedMotion: false,
    });
    expect(mid.x).toBeCloseTo(CHARACTER_STANCE_LERP * 10, 8);

    const frozen = stepStancePosition(mid, target, {
      ballPhase: 'in-motion',
      reducedMotion: false,
    });
    expect(frozen).toEqual(mid);

    const stillFrozen = stepStancePosition(frozen, target, {
      ballPhase: 'in-motion',
      reducedMotion: true,
    });
    expect(stillFrozen).toEqual(mid);
  });

  it('공이 멈추면(at-rest) 목표 스탠스로 보간을 재개한다', () => {
    const paused = { x: 3, y: 1.2, z: -3 };
    const resumed = stepStancePosition(paused, target, {
      ballPhase: 'at-rest',
      reducedMotion: false,
    });
    expect(resumed.x).toBeCloseTo(paused.x + (target.x - paused.x) * CHARACTER_STANCE_LERP, 8);
    expect(resumed.z).toBeCloseTo(paused.z + (target.z - paused.z) * CHARACTER_STANCE_LERP, 8);

    const afterHoled = stepStancePosition(paused, target, {
      ballPhase: 'holed',
      reducedMotion: false,
    });
    expect(afterHoled.x).toBeCloseTo(resumed.x, 8);
  });

  it('모션 감소 시에는 정지 상태에서 목표로 즉시 맞춘다', () => {
    expect(
      stepStancePosition(current, target, {
        ballPhase: 'at-rest',
        reducedMotion: true,
      }),
    ).toEqual(target);

    expect(
      stepStancePosition(current, target, {
        ballPhase: 'in-motion',
        reducedMotion: true,
      }),
    ).toEqual(current);
  });
});
