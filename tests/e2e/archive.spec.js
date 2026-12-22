import { expect, test } from '@playwright/test';

test('restores completed and trashed notes from settings', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.list-title')).toContainText('待完成列表', { timeout: 20_000 });
  const ids = await page.evaluate(async () => {
    const { getServices } = await import('/src/app/context.js');
    const services = getServices();
    const completed = await services.notes.createNote({
      title: '已完成归档测试',
      content: '<p>completed archive</p>',
      parentId: 0,
      categoryId: 0,
      createTime: '2026年12月21日 16:00',
      year: 2026,
      month: 12,
      day: 21,
      timestamp: Date.now(),
    });
    await services.notes.setCompleted(completed, true);
    const deleted = await services.notes.createNote({
      title: '回收站归档测试',
      content: '<p>trash archive</p>',
      parentId: 0,
      categoryId: 0,
      createTime: '2026年12月21日 16:01',
      year: 2026,
      month: 12,
      day: 21,
      timestamp: Date.now(),
    });
    await services.notes.deleteNote(deleted);
    const deletedForever = await services.notes.createNote({
      title: '永久删除归档测试',
      content: '<p>forever archive</p>',
      parentId: 0,
      categoryId: 0,
      createTime: '2026年12月21日 16:02',
      year: 2026,
      month: 12,
      day: 21,
      timestamp: Date.now(),
    });
    await services.notes.deleteNote(deletedForever);
    return {
      completed,
      deleted,
      deletedForever,
    };
  });

  await page.locator('.van-tabbar-item').filter({ hasText: '设置' }).click();
  await expect(page).toHaveURL(/\/Setting$/);
  await page.locator('.van-cell').filter({ hasText: '已完成' }).click();
  await expect(page).toHaveURL(/\/Archive\?tab=completed/);
  await expect(page.locator('.van-tabbar')).toBeHidden();
  const completedRow = page.locator('.note-archive-row').filter({
    hasText: '已完成归档测试',
  });
  await expect(completedRow).toBeVisible();
  await expect(page.locator('.note-archive-row').filter({
    hasText: '回收站归档测试',
  })).toHaveCount(0);

  await completedRow.getByRole('button', { name: '恢复待完成' }).click();
  await expect(completedRow).toHaveCount(0);
  expect(await page.evaluate(async (id) => {
    const { getServices } = await import('/src/app/context.js');
    const note = await getServices().notes.getNote(id);
    return note.state;
  }, ids.completed)).toBe(1);

  await page.locator('.note-archive-page .van-nav-bar__left').click();
  await expect(page).toHaveURL(/\/Setting$/);
  await expect(page.locator('.van-tabbar')).toBeVisible();
  await page.locator('.van-cell').filter({ hasText: '回收站' }).click();
  await expect(page).toHaveURL(/\/Archive\?tab=trash/);
  const deletedRow = page.locator('.note-archive-row').filter({
    hasText: '回收站归档测试',
  });
  const foreverRow = page.locator('.note-archive-row').filter({
    hasText: '永久删除归档测试',
  });
  await expect(deletedRow).toBeVisible();
  await expect(foreverRow).toBeVisible();

  await deletedRow.getByRole('button', { name: '恢复', exact: true }).click();
  await expect(deletedRow).toHaveCount(0);
  await foreverRow.getByRole('button', { name: '永久删除' }).click();
  await expect(page.locator('.van-dialog')).toBeVisible();
  await page.locator('.van-dialog__confirm').click();
  await expect(foreverRow).toHaveCount(0);
  await expect(page.locator('.note-archive-state')).toContainText('回收站为空');
  expect(pageErrors).toEqual([]);
});
