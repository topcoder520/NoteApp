import { expect, test } from '@playwright/test';

const visibleMonths = (page) => page.evaluate(() => {
  const body = document.querySelector('.van-calendar__body');
  const bounds = body.getBoundingClientRect();
  return Array.from(document.querySelectorAll('.van-calendar__month'))
    .filter((month) => {
      const rect = month.getBoundingClientRect();
      return rect.bottom > bounds.top + 1 && rect.top < bounds.bottom - 1;
    })
    .map((month) => ({
      title: month.querySelector('.van-calendar__month-title')?.innerText || '',
      days: month.querySelectorAll('.van-calendar__day[role="gridcell"]').length,
    }));
});

test('keeps calendar days rendered after scrolling and returning to the tab', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.list-title')).toContainText('待完成列表', { timeout: 20_000 });
  await page.locator('.van-tabbar-item').filter({ hasText: '日历' }).click();
  await expect(page).toHaveURL(/\/Calendar$/);
  await expect(page.locator('.van-calendar__month')).not.toHaveCount(0, { timeout: 15_000 });

  // Lazy rendering stays enabled for fast date selection: off-screen months
  // should still use placeholders. The visibility watchdog must keep whichever
  // month is on screen rendered with real days.
  await expect(page.locator('.van-calendar__day:not([role="gridcell"])').first()).toBeVisible();
  expect(await page.locator('.van-calendar__day[role="gridcell"]').count())
    .toBeLessThan(1000);
  await expect.poll(async () => (await visibleMonths(page)).every((month) => month.days > 0))
    .toBe(true);

  await page.evaluate(() => {
    const body = document.querySelector('.van-calendar__body');
    body.scrollTop = Math.max(0, body.scrollTop - 1800);
  });
  await expect.poll(async () => (await visibleMonths(page)).every((month) => month.days > 0))
    .toBe(true);

  await page.locator('.van-tabbar-item').filter({ hasText: '笔记' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.locator('.van-tabbar-item').filter({ hasText: '日历' }).click();
  await expect(page).toHaveURL(/\/Calendar$/);
  await expect.poll(async () => (await visibleMonths(page)).every((month) => month.days > 0))
    .toBe(true);
  await expect(page.locator('.van-calendar__day:not([role="gridcell"])').first()).toBeVisible();
  expect(pageErrors).toEqual([]);
});
