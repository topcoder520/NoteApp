import { expect, test } from '@playwright/test';

test('loads search results beyond the first page', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.list-title')).toContainText('待完成列表', { timeout: 20_000 });
  await page.evaluate(async () => {
    const { getServices } = await import('/src/app/context.js');
    const services = getServices();
    const keyword = '批量搜索测试';
    for (let index = 1; index <= 21; index += 1) {
      await services.notes.createNote({
        title: `${keyword} ${String(index).padStart(2, '0')}`,
        content: `<p>${keyword} 内容 ${index}</p>`,
        parentId: 0,
        categoryId: 0,
        createTime: `2026年12月21日 17:${String(index).padStart(2, '0')}`,
        year: 2026,
        month: 12,
        day: 21,
        timestamp: Date.now() + index,
      });
    }
    await document.querySelector('#app').__vue_app__.config.globalProperties.$router.push({
      path: '/Search',
      query: { kw: keyword, lz: 1 },
    });
  });

  await expect(page).toHaveURL(/\/Search/);
  await expect(page.locator('.van-tabbar')).toBeHidden();
  const rows = page.locator('.list-data .van-row');
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => rows.count()).toBe(20);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => rows.count(), { timeout: 15_000 }).toBe(21);
  expect(pageErrors).toEqual([]);
});
