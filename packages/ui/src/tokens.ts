/** 시각·접근성 디자인 토큰. CSS 변수와 값을 동기화한다. */

export const colors = {
  grassDeep: '#1F5C3A',
  grass: '#3F8F5A',
  fairway: '#A8D08D',
  sand: '#E6D3A3',
  sky: '#B7D7EE',
  earth: '#6B4F3A',
  ball: '#F7F4EC',
  flag: '#D64545',
  ink: '#1C2A22',
  muted: '#4E6357',
  surface: '#F3F7F1',
  danger: '#A12828',
  focus: '#0B5FFF',
} as const;

export const typography = {
  display: { fontSizePx: 40, lineHeight: 1.25 },
  title: { fontSizePx: 28, lineHeight: 1.3 },
  body: { fontSizePx: 20, lineHeight: 1.5 },
  caption: { fontSizePx: 18, lineHeight: 1.45 },
  hud: { fontSizePx: 22, lineHeight: 1.3 },
} as const;

export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 24,
  6: 32,
} as const;

export const touch = {
  /** 주요 조작 최소 터치 타깃 (CSS px) */
  minTargetPx: 56,
  minGapPx: 8,
} as const;

export const textScaleOptions = [1, 1.15, 1.3] as const;

export type TextScale = (typeof textScaleOptions)[number];

export const fontFamily =
  '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

/** sRGB 상대 휘도 (WCAG). */
export function relativeLuminance(hex: string): number {
  const normalized = hex.replace('#', '');
  if (normalized.length !== 6) {
    throw new Error(`지원하지 않는 색 형식: ${hex}`);
  }

  const channels = [0, 2, 4].map((offset) => {
    const value = Number.parseInt(normalized.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  const [r, g, b] = channels;
  if (r === undefined || g === undefined || b === undefined) {
    throw new Error(`색 파싱 실패: ${hex}`);
  }

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background));
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}
