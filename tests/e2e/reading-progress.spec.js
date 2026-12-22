import { expect, test } from '@playwright/test';

test('returns to the first line and remembers reading position for a long note', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.list-title')).toContainText('待完成列表', { timeout: 20_000 });
  const noteId = await page.evaluate(async () => {
    const { getServices } = await import('/src/app/context.js');
    const content = Array.from(
      { length: 180 },
      (_item, index) => `<p>第 ${index + 1} 段 · 阅读进度与回到首行测试内容。</p>`,
    ).join('');
    return getServices().notes.createNote({
      title: 'E2E 阅读进度',
      content,
      contentVersion: 1,
      timestamp: Date.now(),
    });
  });

  const openNote = async () => {
    await page.evaluate(async (id) => {
      const app = document.querySelector('#app').__vue_app__;
      await app.config.globalProperties.$router.push({
        path: '/ViewNote',
        query: { Id: String(id), date: String(Date.now()) },
      });
    }, noteId);
    await expect(page.locator('.note-reader p').first()).toBeVisible({ timeout: 15_000 });
  };

  await openNote();
  await expect(page.locator('.note-content')).toBeVisible();
  await expect(page.locator('.back-to-top')).toHaveCount(0);

  await page.evaluate(() => {
    document.querySelector('.note-content').scrollTop = 1300;
  });
  await expect(page.locator('.back-to-top')).toBeVisible();
  const savedTop = await page.evaluate(() => document.querySelector('.note-content').scrollTop);
  expect(savedTop).toBeGreaterThan(1000);

  await page.locator('.back-to-top').click();
  await expect.poll(
    () => page.evaluate(() => document.querySelector('.note-content').scrollTop),
  ).toBe(0);
  await expect(page.locator('.back-to-top')).toBeHidden();

  await page.evaluate(() => {
    document.querySelector('.note-content').scrollTop = 1300;
  });
  await expect(page.locator('.back-to-top')).toBeVisible();
  const positionBeforeLeaving = await page.evaluate(
    () => document.querySelector('.note-content').scrollTop,
  );
  expect(positionBeforeLeaving).toBeGreaterThan(1000);

  await page.evaluate(async () => {
    const app = document.querySelector('#app').__vue_app__;
    await app.config.globalProperties.$router.push({ path: '/' });
  });
  await expect(page.locator('.list-title')).toBeVisible({ timeout: 10_000 });

  await openNote();
  await expect.poll(
    () => page.evaluate(() => document.querySelector('.note-content')?.scrollTop ?? -1),
    { timeout: 10_000 },
  ).toBeGreaterThan(1000);
  const restoredTop = await page.evaluate(
    () => document.querySelector('.note-content').scrollTop,
  );
  expect(Math.abs(restoredTop - positionBeforeLeaving)).toBeLessThanOrEqual(2);
  await expect(page.locator('.back-to-top')).toBeVisible();
  expect(pageErrors).toEqual([]);
});
