import { expect, test } from '@playwright/test';

test('renders the Tiptap editor and applies formatting from the toolbar', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/tests/fixtures/editor-harness.html');
  const editor = page.locator('.note-editor-content');
  await expect(editor).toContainText('hello from the editor harness');

  await editor.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('加粗文字');
  await page.keyboard.press('Shift+Home');
  await page.getByTitle('粗体').click();

  const html = await page.evaluate(() => window.__noteEditor.getHTML());
  expect(html).toContain('<strong>加粗文字</strong>');
  expect(pageErrors).toEqual([]);
});

test('shows list markers and applies one of several text colors', async ({ page }) => {
  await page.goto('/tests/fixtures/editor-harness.html');
  const editor = page.locator('.note-editor-content');
  await expect(editor).toBeVisible();

  await page.evaluate(() => {
    const current = window.__noteEditor.getEditor();
    current.commands.setContent('<p>列表文字</p>', { emitUpdate: false });
    current.commands.focus();
    current.commands.selectAll();
  });
  await page.getByTitle('无序列表').click();
  const bulletList = editor.locator('ul').first();
  await expect(bulletList).toBeVisible();
  expect(await bulletList.evaluate((el) => getComputedStyle(el).listStyleType)).toBe('disc');

  await page.evaluate(() => {
    const current = window.__noteEditor.getEditor();
    current.commands.setContent('<p>列表文字</p>', { emitUpdate: false });
    current.commands.focus();
    current.commands.selectAll();
  });
  await page.getByTitle('有序列表').click();
  const orderedList = editor.locator('ol').first();
  await expect(orderedList).toBeVisible();
  expect(await orderedList.evaluate((el) => getComputedStyle(el).listStyleType)).toBe('decimal');

  await page.evaluate(() => {
    const current = window.__noteEditor.getEditor();
    current.commands.setContent('<p>彩色文字</p>', { emitUpdate: false });
    current.commands.focus();
    current.commands.selectAll();
  });
  await page.getByTitle('文字颜色').click();
  const colors = page.locator('.color-option');
  await expect(colors).toHaveCount(12);
  await page.locator('.color-option[aria-label="蓝色"]').click();
  await expect(editor.locator('span[style*="color"]')).toContainText('彩色文字');
  expect(await editor.locator('span[style*="color"]').evaluate((el) => getComputedStyle(el).color))
    .toBe('rgb(58, 102, 168)');
});

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n0sAAAAASUVORK5CYII=',
  'base64',
);

test('inserts an image and a file attachment into the editor as resources', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/tests/fixtures/editor-harness.html');
  await expect(page.locator('.note-editor-content')).toBeVisible();

  await page.getByTitle('插入内容').click();
  const imageChooserPromise = page.waitForEvent('filechooser');
  await page.getByText('插入图片', { exact: true }).click();
  const imageChooser = await imageChooserPromise;
  await imageChooser.setFiles({
    name: 'pixel.png',
    mimeType: 'image/png',
    buffer: ONE_PIXEL_PNG,
  });

  const renderedImage = page.locator('.note-image-node img');
  await expect(renderedImage).toBeVisible({ timeout: 10_000 });
  await expect(renderedImage).toHaveAttribute('src', /^blob:/);
  const imageHtml = await page.evaluate(() => window.__noteEditor.getHTML());
  expect(imageHtml).toContain('data-resource-id="');
  expect(imageHtml).not.toMatch(/<img[^>]+src=/);

  await page.getByTitle('插入内容').click();
  const fileChooserPromise = page.waitForEvent('filechooser');
  await page.getByText('插入文件附件', { exact: true }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({
    name: 'hello.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello attachment'),
  });

  const attachment = page.locator('.note-editor-content .note-attachment');
  await expect(attachment).toContainText('hello.txt', { timeout: 10_000 });
  const finalHtml = await page.evaluate(() => window.__noteEditor.getHTML());
  expect(finalHtml).toContain('data-attachment-name="hello.txt"');
  expect(pageErrors).toEqual([]);
});

test('imports an image from pasted HTML as a resource', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/tests/fixtures/editor-harness.html');
  await expect(page.locator('.note-editor-content')).toBeVisible();

  const dataUrl = `data:image/png;base64,${ONE_PIXEL_PNG.toString('base64')}`;
  await page.evaluate((imageDataUrl) => {
    const editor = window.__noteEditor.getEditor();
    editor.commands.setContent('', { emitUpdate: false });
    editor.commands.focus();
    const clipboard = new DataTransfer();
    clipboard.setData(
      'text/html',
      `<p>pasted image text</p><img src="${imageDataUrl}" alt="pasted">`,
    );
    clipboard.setData('text/plain', 'pasted image text');
    document
      .querySelector('.note-editor-content')
      .dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: clipboard,
          bubbles: true,
          cancelable: true,
        }),
      );
  }, dataUrl);

  await expect(page.locator('.note-image-node img')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.note-editor-content')).toContainText('pasted image text');
  const html = await page.evaluate(() => window.__noteEditor.getHTML());
  expect(html).toContain('data-resource-id="');
  expect(html).toContain('alt="pasted"');
  expect(html).not.toMatch(/<img[^>]+src=/);
  expect(pageErrors).toEqual([]);
});

test('inserts an internal note reference from the note picker', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/tests/fixtures/editor-harness.html');
  await expect(page.locator('.note-editor-content')).toBeVisible();
  const noteId = await page.evaluate(async () => {
    return window.__noteEditorServices.notes.createNote({
      title: '被引用笔记',
      content: '<p>reference body</p>',
      contentVersion: 1,
      timestamp: Date.now(),
    });
  });

  await page.getByTitle('插入内容').click();
  await page.getByText('插入笔记引用', { exact: true }).click();
  const picker = page.locator('.note-picker');
  await expect(picker).toBeVisible();
  await expect(picker).toContainText('被引用笔记');
  await picker.getByText('被引用笔记', { exact: true }).click();

  const html = await page.evaluate(() => window.__noteEditor.getHTML());
  expect(html).toContain(`href="appnote:Id=${noteId}"`);
  expect(html).toContain('>被引用笔记</a>');
  expect(pageErrors).toEqual([]);
});
