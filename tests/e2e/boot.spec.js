import { expect, test } from '@playwright/test';

test('boots through the web database adapter and opens the home list', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.boot-error')).toHaveCount(0);
  await expect(page.locator('.list-title')).toContainText('待完成列表', { timeout: 20_000 });
  await expect(page.locator('.van-tabbar')).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('creates a note, shows it on the home list, and persists it across reload', async ({
  page,
}) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await page.locator('.add-box .border').click();
  await expect(page).toHaveURL(/\/AddNote/);

  await page.locator('.addnote-editor-title').fill('E2E 浏览器笔记');
  const editor = page.locator('.note-editor-content');
  await editor.click();
  await page.keyboard.type('hello from the browser adapter');
  await page.locator('.addnote-editor-nav .van-nav-bar__text').filter({ hasText: '保存' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.list-box')).toContainText('E2E 浏览器笔记');

  await page.reload();
  await expect(page.locator('.list-box')).toContainText('E2E 浏览器笔记');
  expect(pageErrors).toEqual([]);
});

test('creates a knowledge base with categories and opens its detail page', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await page.locator('.van-tabbar-item').filter({ hasText: '归类' }).click();
  await expect(page).toHaveURL(/\/Category$/);
  await page.locator('.van-nav-bar__right a').click();
  await expect(page).toHaveURL(/\/AddCategory/);

  await page.locator('.addcycontent input.title').fill('E2E 知识库');

  for (const name of ['分类甲', '分类乙']) {
    await page.locator('.categorylist button').filter({ hasText: '添加' }).click();
    await page.locator('input[placeholder="分类名称"]').fill(name);
    await page.locator('.van-dialog__confirm').click();
    await expect(page.locator('.van-dialog')).toBeHidden();
  }

  await page.locator('.van-nav-bar__text').filter({ hasText: '保存' }).click();
  await expect(page).toHaveURL(/\/Category$/);
  await expect(page.locator('.list-box-cy')).toContainText('E2E 知识库');

  await page.locator('.list-box-cy .van-row').first().click();
  await expect(page).toHaveURL(/\/CategoryDetail/);
  await expect(page.locator('.list-title')).toContainText('知识库详情');
  await expect(page.locator('.cydes')).toContainText('E2E 知识库');
  expect(pageErrors).toEqual([]);
});

test('edits an existing knowledge base title and description', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.list-title')).toContainText('待完成列表', { timeout: 20_000 });
  const id = await page.evaluate(async () => {
    const store = document.querySelector('#app').__vue_app__.config.globalProperties.$store;
    const router = document.querySelector('#app').__vue_app__.config.globalProperties.$router;
    const result = await store.dispatch('addCyNote', {
      Title: 'E2E 待编辑知识库',
      Content: '旧描述',
      CreateTime: '2026年12月21日 10:00',
      Year: 2026,
      Month: 12,
      Day: 21,
      timestamp: Date.now(),
    });
    await router.push({ path: '/AddCategory', query: { Id: result.insertId } });
    return result.insertId;
  });

  await page.locator('.addcycontent input.title').fill('E2E 已编辑知识库');
  await page.locator('.addcycontent textarea.note-content').fill('更新后的知识库描述');
  await page.locator('.van-nav-bar__text').filter({ hasText: '保存' }).click();
  await expect(page.locator('.addcycontent')).toBeHidden();

  const saved = await page.evaluate(async (noteId) => {
    const store = document.querySelector('#app').__vue_app__.config.globalProperties.$store;
    const note = await store.dispatch('getNoteById', noteId);
    return { title: note.Title, content: note.Content };
  }, id);

  expect(saved).toEqual({
    title: 'E2E 已编辑知识库',
    content: '更新后的知识库描述',
  });
  expect(pageErrors).toEqual([]);
});
