import type { AccessibilityPreset } from '@park-golf/online-service';
import { type TextScale } from '@park-golf/ui';
import { applyTextScale } from './textScale';

export type ContrastMode = 'normal' | 'high';

export const accessibilityPresetOptions = [
  { id: 'default' as const, label: '기본' },
  { id: 'large-text' as const, label: '큰 글자' },
  { id: 'high-contrast' as const, label: '고대비' },
];

/** 프로필 접근성 프리셋을 문서 루트 글자 배율·고대비 모드로 변환한다. */
export function appearanceFromPreset(preset: AccessibilityPreset): {
  readonly textScale: TextScale;
  readonly contrast: ContrastMode;
} {
  switch (preset) {
    case 'large-text':
      return { textScale: 1.3, contrast: 'normal' };
    case 'high-contrast':
      return { textScale: 1.15, contrast: 'high' };
    default:
      return { textScale: 1, contrast: 'normal' };
  }
}

/** 고대비 토큰을 문서 루트에 적용하거나 해제한다. */
export function applyContrastMode(root: HTMLElement, contrast: ContrastMode): void {
  if (contrast === 'high') {
    root.setAttribute('data-pg-contrast', 'high');
    return;
  }
  root.removeAttribute('data-pg-contrast');
}

/** 프리셋에 맞춰 글자 배율과 고대비를 함께 적용한다. */
export function applyAccessibilityAppearance(
  root: HTMLElement,
  preset: AccessibilityPreset,
): { readonly textScale: TextScale; readonly contrast: ContrastMode } {
  const appearance = appearanceFromPreset(preset);
  applyTextScale(root, appearance.textScale);
  applyContrastMode(root, appearance.contrast);
  return appearance;
}
