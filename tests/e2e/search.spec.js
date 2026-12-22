import { expect, test } from '@playwright/test';

test('loads search results beyond the first page', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.list-title')).toContainText('待完成列表', { timeout: 20_000 });
  await page.evaluate(async () => {
    const store = document.querySelector('#app').__vue_app__.config.globalProperties.$store;
    const keyword = '批量搜索测试';
    for (let index = 1; index <= 21; index += 1) {
      await store.dispatch('addNote', {
        Title: `${keyword} ${String(index).padStart(2, '0')}`,
        Content: `<p>${keyword} 内容 ${index}</p>`,
        ParentId: 0,
        note_category_Id: 0,
        CreateTime: `2026年12月21日 17:${String(index).padStart(2, '0')}`,
        Year: 2026,
        Month: 12,
        Day: 21,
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
