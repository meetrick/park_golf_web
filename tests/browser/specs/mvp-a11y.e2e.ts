import { expect, test, type Page } from '@playwright/test';

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test.describe('MVP 접근성 검증 (#26)', () => {
  test('터치 목표·랜드마크·상태 라이브 영역을 갖춘다', async ({ page }) => {
    await page.goto('./');

    await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
    await expect(page.getByRole('navigation', { name: '화면 전환' })).toBeVisible();
    await expect(page.getByRole('region', { name: '플레이 영역' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: '플레이 조작' })).toBeVisible();
    await expect(page.getByRole('status')).toBeVisible();
    await expect(page.getByRole('img', { name: '파크골프 코스 3D 화면' })).toBeVisible();

    const primary = page.getByRole('button', { name: '샷', exact: true });
    const box = await primary.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(56);

    await expect(page.getByRole('combobox', { name: '글자 크기' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: '코스 선택' })).toBeVisible();
    await expect(page.getByRole('slider', { name: '샷 방향' })).toBeVisible();
    await expect(page.getByRole('slider', { name: '샷 세기' })).toBeVisible();

    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(2);
  });

  test('글자 130%와 320px 뷰포트에서 가로 넘침 없이 샷 버튼이 클릭 가능하다', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./');
    await page.getByRole('combobox', { name: '글자 크기' }).selectOption('1.3');

    const shoot = page.getByRole('button', { name: '샷', exact: true });
    await expect(shoot).toBeVisible();
    await shoot.scrollIntoViewIfNeeded();
    const box = await shoot.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(2);
    await shoot.click({ trial: true });
  });

  test('플레이 영역 키보드로 조준·세기를 바꾸고 모션 감소에서 결과까지 간다', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');

    const playArea = page.getByRole('region', { name: '플레이 영역' });
    await playArea.focus();
    await expect(playArea).toBeFocused();

    const heading = page.getByRole('slider', { name: '샷 방향' });
    const power = page.getByRole('slider', { name: '샷 세기' });
    const beforeHeading = await heading.inputValue();
    const beforePower = await power.inputValue();

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowUp');
    await expect(heading).not.toHaveValue(beforeHeading);
    await expect(power).not.toHaveValue(beforePower);

    await heading.fill('0');
    await power.fill('72');
    await playArea.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText(/공이 멈췄습니다\./)).toBeVisible();

    await page.getByRole('button', { name: '퍼트' }).click();
    await heading.fill('294');
    await power.fill('47');
    await playArea.focus();
    await page.keyboard.press(' ');
    await expect(page.getByText('홀인! 2타입니다.')).toBeVisible();

    const results = page.getByRole('region', { name: '결과 화면' });
    await expect(results).toBeVisible();
    await expect(results.getByRole('heading', { name: '라운드 결과' })).toBeVisible();
    await expect(results.getByRole('button', { name: '다시 플레이' })).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(2);
  });

  test('문서 CSS zoom 200% 근사에서도 샷 버튼과 결과 화면이 잘리지 않는다', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await page.evaluate(() => {
      document.documentElement.style.zoom = '2';
    });

    const shoot = page.getByRole('button', { name: '샷', exact: true });
    await shoot.scrollIntoViewIfNeeded();
    await expect(shoot).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(2);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('slider', { name: '샷 방향' }).fill('0');
    await page.getByRole('slider', { name: '샷 세기' }).fill('72');
    await shoot.click();
    await expect(page.getByText(/공이 멈췄습니다\./)).toBeVisible();
    await page.getByRole('button', { name: '퍼트' }).click();
    await page.getByRole('slider', { name: '샷 방향' }).fill('294');
    await page.getByRole('slider', { name: '샷 세기' }).fill('47');
    await shoot.click();
    await expect(page.getByRole('region', { name: '결과 화면' })).toBeVisible();
    await page.getByRole('button', { name: '다시 플레이' }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: '다시 플레이' })).toBeVisible();
  });
});
