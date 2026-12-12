import { describe, expect, it } from 'vitest';
import {
  isPlayScreenShortcutAllowed,
  shouldIgnoreAimShortcut,
  shouldIgnorePlayShortcut,
} from '../src/keyboardPlay';

describe('플레이 단축키 포커스 가드', () => {
  it('버튼·입력 포커스에서는 샷 단축키를 무시한다', () => {
    const button = {
      closest: (selector: string) => (selector.includes('button') ? button : null),
    } as unknown as Element;
    expect(shouldIgnorePlayShortcut(button)).toBe(true);

    const input = {
      closest: (selector: string) => (selector.includes('input') ? input : null),
    } as unknown as Element;
    expect(shouldIgnorePlayShortcut(input)).toBe(true);
  });

  it('슬라이더 포커스에서는 조준 화살표 단축키를 무시한다', () => {
    const slider = {
      closest: (selector: string) => (selector.includes('input') ? slider : null),
    } as unknown as Element;
    expect(shouldIgnoreAimShortcut(slider)).toBe(true);
    expect(shouldIgnoreAimShortcut(null)).toBe(false);
  });

  it('플레이 화면에서만 단축키를 허용한다', () => {
    expect(isPlayScreenShortcutAllowed('play')).toBe(true);
    expect(isPlayScreenShortcutAllowed('scorecard')).toBe(false);
    expect(isPlayScreenShortcutAllowed('results')).toBe(false);
  });

  it('일반 문서 포커스에서는 샷 단축키를 허용한다', () => {
    const body = {
      closest: () => null,
    } as unknown as Element;
    expect(shouldIgnorePlayShortcut(body)).toBe(false);
    expect(shouldIgnorePlayShortcut(null)).toBe(false);
  });
});
