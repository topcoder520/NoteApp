import { expect, test } from '@playwright/test';

test('opens the calendar alarm page from the calendar', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.list-title')).toContainText('待完成列表', { timeout: 20_000 });
  await page.locator('.van-tabbar-item').filter({ hasText: '日历' }).click();
  await expect(page).toHaveURL(/\/Calendar$/);
  await expect(page.locator('.van-calendar__month')).not.toHaveCount(0, { timeout: 15_000 });

  await page.locator('.calendar-alarm-entry').click();
  await expect(page).toHaveURL(/\/CalendarAlarm\?date=/);
  await expect(page.locator('.van-nav-bar__title')).toHaveText('日历闹钟');
  // The browser test adapter has no native alarm bridge. It should explain
  // that clearly instead of offering a form that cannot schedule anything.
  await expect(page.locator('.alarm-unsupported')).toContainText('不支持日历闹钟');
  expect(pageErrors).toEqual([]);
});
