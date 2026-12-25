import { expect, test } from '@playwright/test';

test('keeps the note directory button fully on screen and opens its popup', async ({
  page,
}) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await page.locator('.add-box .border').click();
  await page.locator('.addnote-editor-title').fill('目录按钮测试笔记');
  await page.locator('.note-editor-content').click();
  await page.keyboard.type('directory button body');
  await page.locator('.addnote-editor-nav .van-nav-bar__text').filter({ hasText: '保存' }).click();

  await page.locator('.list-box .van-row').filter({ hasText: '目录按钮测试笔记' }).first().click();
  await expect(page).toHaveURL(/\/ViewNote/);
  await expect(page.locator('.note-reader')).toContainText('directory button body');

  const button = page.locator('.leftMenu');
  await expect(button).toBeVisible();
  const box = await button.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.width).toBeGreaterThanOrEqual(48);
  expect(box.height).toBeGreaterThanOrEqual(48);
  await expect(button).toContainText('目录');

  await button.click();
  await expect(page.locator('.menutitle')).toBeVisible();
  await expect(button).toContainText('关闭');
  await expect(button).toHaveAttribute('aria-label', '关闭分类目录');

  await button.click();
  await expect(page.locator('.menutitle')).toBeHidden();
  await expect(button).toContainText('目录');
  await expect(button).toHaveAttribute('aria-label', '打开分类目录');
  expect(pageErrors).toEqual([]);
});
