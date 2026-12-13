import { expect, test } from '@playwright/test';

test('3홀을 순서대로 완료하고 누적 7타를 표시한다', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.getByRole('combobox', { name: '코스 선택' }).selectOption('songdo-moonlight-inspired-3hole');

  const routes = [
    { shots: [[0, 77], [199, 18]], total: 2 },
    { shots: [[0, 92], [325, 16]], total: 4 },
    { shots: [[0, 98], [0, 68], [181, 17]], total: 7 },
  ] as const;
  const shoot = page.getByRole('button', { name: '샷', exact: true });
  const heading = page.getByRole('slider', { name: '샷 방향' });
  const power = page.getByRole('slider', { name: '샷 세기' });
  const strokes = page.locator('dt').filter({ hasText: /^타수$/ }).locator('xpath=following-sibling::dd');
  const results = page.getByRole('region', { name: '결과 화면' });
  const next = results.getByRole('button', { name: '다음 홀' });

  for (const [index, { shots, total }] of routes.entries()) {
    await expect(page.getByText(`홀 ${index + 1} / 3`, { exact: true })).toBeVisible();
    await expect(strokes).toHaveText('0');
    for (const [strokeIndex, [angle, percent]] of shots.entries()) {
      await heading.fill(String(angle));
      await power.fill(String(percent));
      await shoot.click();
      if (strokeIndex + 1 < shots.length) await expect(strokes).toHaveText(String(strokeIndex + 1));
    }

    await expect(page.getByText(`홀인! ${shots.length}타입니다.`)).toBeVisible();
    await expect(results.getByText(new RegExp(`총타 ${total}타`))).toBeVisible();
    if (index + 1 < routes.length) await next.click();
  }
  await expect(results.getByRole('heading', { name: '라운드 결과' })).toBeVisible();
  await expect(results.getByRole('cell', { name: '전 홀 완료' })).toBeVisible();
  await expect(next).toHaveCount(0);
  await results.getByRole('button', { name: '다시 플레이' }).click();
  await expect(page.getByText('홀 1 / 3', { exact: true })).toBeVisible();
  await expect(strokes).toHaveText('0');
});
