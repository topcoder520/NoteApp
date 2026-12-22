import { expect, test } from '@playwright/test';

function buildWordLikeHtml(targetBytes = 500 * 1024) {
  const paragraphs = [];
  let total = 0;
  let index = 0;
  while (total < targetBytes) {
    const paragraph = `<p><span style="font-family: Calibri; font-size: 11pt; color: #333333; mso-bidi-font-weight: normal;">段落 ${index} - 这是从 Word 复制出来的带有大量内联样式的测试内容。</span><span style="font-size: 11pt;"> 用于验证粘贴性能。</span></p>`;
    paragraphs.push(paragraph);
    total += paragraph.length;
    index += 1;
  }
  return paragraphs.join('');
}

test('measures a large Word-like HTML paste', async ({ page }) => {
  await page.goto('/tests/fixtures/editor-harness.html');
  await expect(page.locator('.note-editor-content')).toBeVisible();

  const result = await page.evaluate(async (html) => {
    const editor = window.__noteEditor.getEditor();
    editor.commands.setContent('', { emitUpdate: false });
    editor.commands.focus();
    await new Promise((resolve) => requestAnimationFrame(resolve));

    const clipboard = new DataTransfer();
    clipboard.setData('text/html', html);
    clipboard.setData('text/plain', 'large paste');
    const event = new ClipboardEvent('paste', {
      clipboardData: clipboard,
      bubbles: true,
      cancelable: true,
    });
    const start = performance.now();
    document.querySelector('.note-editor-content').dispatchEvent(event);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const elapsedMs = performance.now() - start;
    const output = window.__noteEditor.getHTML();
    return {
      elapsedMs,
      inputBytes: html.length,
      outputBytes: output.length,
      domNodes: document.querySelectorAll('.note-editor-content *').length,
    };
  }, buildWordLikeHtml(500 * 1024));

  expect(result.outputBytes).toBeGreaterThan(0);
  expect(result.domNodes).toBeGreaterThan(0);
  // Regression guard, intentionally generous for CI/headless hardware.
  expect(result.elapsedMs).toBeLessThan(5000);
});
