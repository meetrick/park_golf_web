import { describe, expect, it } from 'vitest';
import {
  applyCharacterPose,
  createSoftCharacter,
  getCharacterPose,
} from '../src/character';
import { disposeObject3D } from '../src/proceduralAssets';

describe('소프트 캐릭터 포즈', () => {
  it('대기 포즈로 생성된다', () => {
    const character = createSoftCharacter();
    expect(getCharacterPose(character)).toBe('idle');
    expect(character.getObjectByName('club')).toBeTruthy();
    expect(character.getObjectByName('head')).toBeTruthy();
    disposeObject3D(character);
  });

  it('샷·홀인 포즈로 전환된다', () => {
    const character = createSoftCharacter();
    applyCharacterPose(character, 'shot', true);
    expect(getCharacterPose(character)).toBe('shot');
    applyCharacterPose(character, 'holed', true);
    expect(getCharacterPose(character)).toBe('holed');
    disposeObject3D(character);
  });

  it('모션 감소 모드에서도 포즈를 즉시 적용한다', () => {
    const character = createSoftCharacter();
    applyCharacterPose(character, 'shot', true);
    const rightArm = character.getObjectByName('right-arm');
    expect(rightArm).toBeTruthy();
    expect(getCharacterPose(character)).toBe('shot');
    disposeObject3D(character);
  });
});
