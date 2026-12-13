import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../../..');

function read(rel: string): string {
  return readFileSync(resolve(root, rel), 'utf8');
}

describe('글자 배율 CSS 계약', () => {
  it('배율 곱셈은 :root font-size에만 두고 자식 토큰에는 다시 곱하지 않는다', () => {
    const tokens = read('packages/ui/src/tokens.css');
    const rootScaled = tokens.match(
      /:root\s*\{[^}]*font-size:\s*calc\(var\(--pg-font-body\)\s*\*\s*var\(--pg-text-scale\)\)/s,
    );
    expect(rootScaled).not.toBeNull();

    const childFiles = [
      'packages/ui/src/tokens.css',
      'packages/ui/src/scorecard.css',
      'apps/web/src/app.css',
      'apps/gameplay-prototype/src/prototype.css',
    ];

    for (const file of childFiles) {
      const css = read(file);
      const withoutRootBlock = file.endsWith('tokens.css')
        ? css.replace(/:root\s*\{[\s\S]*?\n\}/, '')
        : css;
      expect(withoutRootBlock).not.toMatch(/\*\s*var\(--pg-text-scale\)/);
    }
  });
});
