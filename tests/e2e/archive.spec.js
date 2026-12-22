import { expect, test } from '@playwright/test';

test('restores completed and trashed notes from settings', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.list-title')).toContainText('待完成列表', { timeout: 20_000 });
  const ids = await page.evaluate(async () => {
    const store = document.querySelector('#app').__vue_app__.config.globalProperties.$store;
    const completed = await store.dispatch('addNote', {
      Title: '已完成归档测试',
      Content: '<p>completed archive</p>',
      ParentId: 0,
      note_category_Id: 0,
      CreateTime: '2026年12月21日 16:00',
      Year: 2026,
      Month: 12,
      Day: 21,
      timestamp: Date.now(),
    });
    await store.dispatch('updateNoteCompletion', {
      Id: completed.insertId,
      completed: true,
    });
    const deleted = await store.dispatch('addNote', {
      Title: '回收站归档测试',
      Content: '<p>trash archive</p>',
      ParentId: 0,
      note_category_Id: 0,
      CreateTime: '2026年12月21日 16:01',
      Year: 2026,
      Month: 12,
      Day: 21,
      timestamp: Date.now(),
    });
    await store.dispatch('delNote', { Id: deleted.insertId, real: 1 });
    const deletedForever = await store.dispatch('addNote', {
      Title: '永久删除归档测试',
      Content: '<p>forever archive</p>',
      ParentId: 0,
      note_category_Id: 0,
      CreateTime: '2026年12月21日 16:02',
      Year: 2026,
      Month: 12,
      Day: 21,
      timestamp: Date.now(),
    });
    await store.dispatch('delNote', { Id: deletedForever.insertId, real: 1 });
    return {
      completed: completed.insertId,
      deleted: deleted.insertId,
      deletedForever: deletedForever.insertId,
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
    const store = document.querySelector('#app').__vue_app__.config.globalProperties.$store;
    const note = await store.dispatch('getNoteById', id);
    return note.State;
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
