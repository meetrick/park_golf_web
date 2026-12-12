import { describe, expect, it } from 'vitest';
import { colors, contrastRatio, touch } from '../src/tokens';

describe('디자인 토큰 접근성', () => {
  it('본문 잉크와 표면 대비가 4.5:1 이상이다', () => {
    expect(contrastRatio(colors.ink, colors.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('주요 CTA 글자와 배경 대비가 4.5:1 이상이다', () => {
    expect(contrastRatio(colors.ball, colors.grassDeep)).toBeGreaterThanOrEqual(4.5);
  });

  it('위험 상태 글자와 배경 대비가 4.5:1 이상이다', () => {
    expect(contrastRatio(colors.ball, colors.danger)).toBeGreaterThanOrEqual(4.5);
  });

  it('주요 터치 타깃 최소값이 56px이다', () => {
    expect(touch.minTargetPx).toBeGreaterThanOrEqual(56);
  });
});
