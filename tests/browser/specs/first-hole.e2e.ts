import { expect, test, type Locator } from '@playwright/test';

async function setRangeValue(slider: Locator, value: number): Promise<void> {
  await slider.fill(String(value));
  await expect(slider).toHaveValue(String(value));
}

test.describe('첫 플레이 가능 홀 브라우저 통합 검증 (#24)', () => {
  test('정적 배포 경로(/park_golf_web/)에서 로그인 없이 로드되고 에셋·콘솔 오류가 없다', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const failedResponses: string[] = [];

    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });
    page.on('response', (response) => {
      if (response.status() >= 400) {
        failedResponses.push(`${response.status()} ${response.url()}`);
      }
    });

    await page.goto('./');

    await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
    await expect(page.getByRole('heading', { name: '파크골프 웹' })).toBeVisible();
    await expect(page.getByText('연습 1홀 코스 · 기준 타수 3타')).toBeVisible();

    const shootButton = page.getByRole('button', { name: '샷', exact: true });
    await expect(shootButton).toBeVisible();
    const box = await shootButton.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflowPx).toBeLessThanOrEqual(2);

    expect(pageErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test('첫 홀을 2타로 완료하고 스코어·결과 화면 및 다시 플레이를 검증한다', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');

    const headingSlider = page.getByLabel('샷 방향');
    const powerSlider = page.getByLabel('샷 세기');
    const shootButton = page.getByRole('button', { name: '샷', exact: true });

    // 1타: 일반 샷 0도, 72%
    await page.getByRole('button', { name: '일반 샷' }).click();
    await setRangeValue(headingSlider, 0);
    await setRangeValue(powerSlider, 72);
    await shootButton.click();

    await expect(page.getByText(/공이 멈췄습니다\./)).toBeVisible();

    // 2타: 퍼트 294도, 47% -> 2타 홀인 및 결과 화면 전환
    await page.getByRole('button', { name: '퍼트' }).click();
    await setRangeValue(headingSlider, 294);
    await setRangeValue(powerSlider, 47);
    await shootButton.click();

    await expect(page.getByText('홀인! 2타입니다.')).toBeVisible();
    const results = page.getByRole('region', { name: '결과 화면' });
    await expect(results.getByRole('heading', { name: '라운드 결과' })).toBeVisible();
    await expect(results.getByText(/총타 2타/)).toBeVisible();
    await expect(results.getByRole('row', { name: /practice-hole-1.*완료/ })).toBeVisible();
    await expect(page.getByRole('button', { name: '다시 플레이' })).toBeVisible();

    // 다시 플레이 시 초기 상태로 복귀
    await page.getByRole('button', { name: '다시 플레이' }).click();
    await expect(page.getByText('방향과 세기를 고른 뒤 샷을 하세요.')).toBeVisible();
    const strokeCount = page.locator('dt').filter({ hasText: /^타수$/ }).locator('xpath=following-sibling::dd');
    await expect(strokeCount).toHaveText('0');
  });

  test('연습 경계 이탈 시 이전 위치 복귀와 1타 기록 및 다시 시작을 검증한다', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');

    const headingSlider = page.getByLabel('샷 방향');
    const powerSlider = page.getByLabel('샷 세기');
    const shootButton = page.getByRole('button', { name: '샷', exact: true });

    await page.getByRole('button', { name: '일반 샷' }).click();
    await setRangeValue(headingSlider, 90);
    await setRangeValue(powerSlider, 100);
    await shootButton.click();

    await expect(
      page.getByText('연습 경계를 벗어나 이전 위치로 돌아왔습니다. 1타가 기록됐습니다.'),
    ).toBeVisible();

    await page.getByRole('button', { name: '다시 시작' }).click();
    await expect(page.getByText('방향과 세기를 고른 뒤 샷을 하세요.')).toBeVisible();
  });
});
