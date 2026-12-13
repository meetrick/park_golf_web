import { describe, expect, it } from 'vitest';
import {
  appearanceFromPreset,
  applyAccessibilityAppearance,
  applyContrastMode,
} from '../src/accessibilityAppearance';

describe('접근성 프리셋 화면 반영', () => {
  it('프리셋별 글자 배율과 고대비 모드를 매핑한다', () => {
    expect(appearanceFromPreset('default')).toEqual({ textScale: 1, contrast: 'normal' });
    expect(appearanceFromPreset('large-text')).toEqual({ textScale: 1.3, contrast: 'normal' });
    expect(appearanceFromPreset('high-contrast')).toEqual({ textScale: 1.15, contrast: 'high' });
  });

  it('문서 루트에 배율과 data-pg-contrast를 적용·해제한다', () => {
    const properties = new Map<string, string>();
    const attributes = new Map<string, string>();
    const root = {
      style: {
        setProperty: (name: string, value: string) => {
          properties.set(name, value);
        },
        getPropertyValue: (name: string) => properties.get(name) ?? '',
      },
      setAttribute: (name: string, value: string) => {
        attributes.set(name, value);
      },
      removeAttribute: (name: string) => {
        attributes.delete(name);
      },
      getAttribute: (name: string) => attributes.get(name) ?? null,
    } as unknown as HTMLElement;

    applyAccessibilityAppearance(root, 'large-text');
    expect(root.style.getPropertyValue('--pg-text-scale')).toBe('1.3');
    expect(root.getAttribute('data-pg-contrast')).toBeNull();

    applyAccessibilityAppearance(root, 'high-contrast');
    expect(root.style.getPropertyValue('--pg-text-scale')).toBe('1.15');
    expect(root.getAttribute('data-pg-contrast')).toBe('high');

    applyContrastMode(root, 'normal');
    expect(root.getAttribute('data-pg-contrast')).toBeNull();
  });
});
