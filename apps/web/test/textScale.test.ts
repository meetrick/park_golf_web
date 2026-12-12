import { describe, expect, it } from 'vitest';
import { textScaleOptions } from '@park-golf/ui';
import { applyTextScale } from '../src/textScale';

describe('글자 크기 배율', () => {
  it('루트 스타일에 --pg-text-scale을 설정한다', () => {
    const properties = new Map<string, string>();
    const root = {
      style: {
        setProperty: (name: string, value: string) => {
          properties.set(name, value);
        },
        getPropertyValue: (name: string) => properties.get(name) ?? '',
      },
    } as unknown as HTMLElement;

    for (const scale of textScaleOptions) {
      applyTextScale(root, scale);
      expect(root.style.getPropertyValue('--pg-text-scale')).toBe(String(scale));
    }
  });
});
