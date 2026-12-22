import { expect, test } from '@playwright/test';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n0sAAAAASUVORK5CYII=',
  'base64',
);

test('opens a new-format note in the reader and edits it with the Tiptap editor', async ({
  page,
}) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await page.locator('.add-box .border').click();
  await page.locator('.addnote-editor-title').fill('阅读器联调笔记');
  const editor = page.locator('.note-editor-content');
  await editor.click();
  await page.keyboard.type('reader integration body');
  await page.locator('.addnote-editor-nav .van-nav-bar__text').filter({ hasText: '保存' }).click();

  await expect(page.locator('.list-box')).toContainText('阅读器联调笔记');
  await page.locator('.list-box .van-row').filter({ hasText: '阅读器联调笔记' }).first().click();
  await expect(page).toHaveURL(/\/ViewNote/);
  await expect(page.locator('.note-reader')).toContainText('reader integration body');

  await page.locator('.van-nav-bar__right').click();
  await page.locator('.van-action-sheet__item').filter({ hasText: '编辑笔记' }).click();
  await expect(page).toHaveURL(/\/AddNote/);
  await expect(page.locator('.note-editor-content')).toContainText('reader integration body');

  await page.locator('.note-editor-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' edited');
  await page.locator('.addnote-editor-nav .van-nav-bar__text').filter({ hasText: '保存' }).click();

  await expect(page).toHaveURL(/\/ViewNote/);
  await expect(page.locator('.note-reader')).toContainText('reader integration body edited');
  expect(pageErrors).toEqual([]);
});

test('saves an image resource from the add page and renders it in the reader', async ({
  page,
}) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await page.locator('.add-box .border').click();
  await page.locator('.addnote-editor-title').fill('页面图片笔记');
  await page.locator('.note-editor-content').click();
  await page.keyboard.type('image body');

  await page.getByTitle('插入内容').click();
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByText('插入图片', { exact: true }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'page-pixel.png',
    mimeType: 'image/png',
    buffer: ONE_PIXEL_PNG,
  });
  await expect(page.locator('.note-image-node img')).toBeVisible({ timeout: 10_000 });

  await page.locator('.addnote-editor-nav .van-nav-bar__text').filter({ hasText: '保存' }).click();
  await expect(page.locator('.list-box')).toContainText('页面图片笔记');
  await page.locator('.list-box .van-row').filter({ hasText: '图片笔记' }).first().click();
  await expect(page.locator('.note-reader')).toContainText('image body');
  const image = page.locator('.note-reader img[data-resource-id]');
  await expect(image).toHaveAttribute('src', /^blob:/);
  await page.reload();
  await page.locator('.list-box .van-row').filter({ hasText: '图片笔记' }).first().click();
  await expect(page.locator('.note-reader img[data-resource-id]')).toHaveAttribute(
    'src',
    /^blob:/,
  );
  expect(pageErrors).toEqual([]);
});

test('persists a task checkbox toggled in the reader', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await page.locator('.add-box .border').click();
  await page.locator('.addnote-editor-title').fill('待办勾选笔记');
  const editor = page.locator('.note-editor-content');
  await editor.click();
  await page.getByTitle('待办列表').click();
  await page.keyboard.type('需要完成的事项');
  await page.locator('.addnote-editor-nav .van-nav-bar__text').filter({ hasText: '保存' }).click();

  await expect(page.locator('.list-box')).toContainText('待办勾选笔记');
  await page.locator('.list-box .van-row').filter({ hasText: '待办勾选笔记' }).first().click();
  const checkbox = page.locator('.note-reader input[type="checkbox"]');
  await expect(checkbox).toBeVisible();
  await checkbox.click();
  await expect(checkbox).toBeChecked();
  await page.waitForTimeout(800);
  await page.reload();
  await page.locator('.list-box .van-row').filter({ hasText: '待办勾选笔记' }).first().click();
  await expect(page.locator('.note-reader input[type="checkbox"]')).toBeChecked();
  expect(pageErrors).toEqual([]);
});

test('assigns a new note to a knowledge base category', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.list-title')).toContainText('待完成列表', { timeout: 20_000 });
  const location = await page.evaluate(async () => {
    const { getServices } = await import('/src/app/context.js');
    const services = getServices();
    const knowledgeBase = await services.knowledgeBases.createKnowledgeBase({
      title: 'E2E 分类知识库',
      content: '分类选择测试',
      categories: [],
      createTime: '2026年12月21日 10:30',
      year: 2026,
      month: 12,
      day: 21,
      timestamp: Date.now(),
    });
    const categoryId = await services.categories.createCategory(knowledgeBase.id, {
      name: '分类甲',
      description: '',
    });
    return {
      parentId: knowledgeBase.id,
      categoryId,
    };
  });

  await page.locator('.add-box .border').click();
  await page.locator('.addnote-editor-title').fill('分类选择笔记');
  await page.locator('.note-editor-content').click();
  await page.keyboard.type('category picker body');
  await page.locator('.addnote-editor-category').click();
  const option = page.locator('.van-action-sheet__item').filter({
    hasText: 'E2E 分类知识库/分类甲',
  });
  await expect(option).toBeVisible({ timeout: 10_000 });
  await option.click();
  await expect(page.locator('.addnote-editor-category')).toContainText(
    'E2E 分类知识库/分类甲',
  );
  await page.locator('.addnote-editor-nav .van-nav-bar__text').filter({ hasText: '保存' }).click();
  await expect(page).toHaveURL(/\/$/);

  const saved = await page.evaluate(async (parentId) => {
    const { getServices } = await import('/src/app/context.js');
    const rows = await getServices().notes.listNotes({
      status: 'all',
      knowledgeBaseId: parentId,
      sort: 'category',
      all: true,
    });
    return rows.map((row) => ({
      title: row.title,
      parentId: row.parentId,
      categoryId: row.categoryId,
    }));
  }, location.parentId);

  expect(saved).toContainEqual({
    title: '分类选择笔记',
    parentId: location.parentId,
    categoryId: location.categoryId,
  });
  expect(pageErrors).toEqual([]);
});
