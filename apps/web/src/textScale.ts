import type { TextScale } from '@park-golf/ui';

/** 문서 루트에 UI 토큰 글자 배율을 적용한다. */
export function applyTextScale(root: HTMLElement, scale: TextScale): void {
  root.style.setProperty('--pg-text-scale', String(scale));
}
