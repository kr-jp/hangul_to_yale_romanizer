// 입력기 — 한글이나 일본어를 조합하는 동안 누르는 글쇠
import type { Locator } from 'playwright/test';
import { EXAMPLE, expect, t, test } from './app.ts';

// Chrome과 달리 Safari는 조합이 끝난 뒤에 이 글쇠를 알린다. isComposing이 거짓이고 번호 229로만 구별된다
test('일본어 변환을 취소하는 Esc로는 창이 닫히지 않고, 적던 글이 남는다', async ({ app, page }) => {
  const cancel = (field: Locator) => field.dispatchEvent('keydown', { key: 'Escape', keyCode: 229 });
  await app.open();
  await app.choice('Yale → 한글').click();
  await app.input.fill('mul-i issta');
  await expect(app.output).toHaveValue('물이 있다'); // 변환이 끝나야 복사되고, 복사해야 변환 기록에 남는다
  await app.button(t.copyBtn).click();

  // 단어를 고치는 칸
  await app.word('물이').click();
  const word = page.getByLabel(t.editLabel);
  await word.fill('みず');
  await cancel(word);
  await expect(word).toHaveValue('みず');
  await word.press('Escape');
  await expect(word).toHaveCount(0);

  // 변환 기록에서 찾는 칸과 태그 칸
  await app.button(t.openHist).click();
  const history = page.getByRole('dialog');
  await cancel(history.getByLabel(t.histSearchPlaceholder));
  await history.getByRole('button', { name: t.histAddTag }).click();
  const tag = history.getByLabel(t.addTagPrompt);
  await tag.fill('ろんぶん');
  await cancel(tag);
  await expect(tag).toHaveValue('ろんぶん');
});

// 입력기가 보내는 것과 같은 조합 과정. 이렇게 흉내 내는 방법은 Chromium에만 있다
test.describe('조합', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', '조합 과정을 흉내 낼 수 있는 것은 Chromium뿐이다');

  test('한글을 조합하는 동안에도 글자와 글로스가 흐트러지지 않는다', async ({ app, page }) => {
    await app.open();
    await app.writeExample();
    await app.input.focus(); // 커서는 글의 끝에 있다
    const ime = await page.context().newCDPSession(page);
    for (const text of ['ㄷ', '다', '닥', '달']) {
      await ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
      await expect(app.input).toHaveValue(EXAMPLE.line + text);
    }
    await ime.send('Input.insertText', { text: '달' });
    await expect(app.input).toHaveValue(EXAMPLE.line + '달');
    await expect(app.output).toHaveValue(/mekesstatal/);
    await expect(app.gloss('밥을')).toHaveValue(EXAMPLE.glosses.밥을);

    await page.keyboard.press('Backspace');
    await app.expectExample();
  });

  test('글자를 확정하는 Enter로는 태그가 붙지 않고, 한 번 더 눌러야 붙는다', async ({ app, page }) => {
    await app.open();
    await app.input.fill(EXAMPLE.line);
    await app.button(t.copyBtn).click();
    await app.button(t.openHist).click();
    const history = page.getByRole('dialog');
    const field = history.getByLabel(t.addTagPrompt);
    await history.getByRole('button', { name: t.histAddTag }).click();

    const ime = await page.context().newCDPSession(page);
    await ime.send('Input.imeSetComposition', { text: 'ろんぶん', selectionStart: 4, selectionEnd: 4 });
    await ime.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229 });
    await ime.send('Input.insertText', { text: '論文' });
    await expect(field).toHaveValue('論文');
    await page.keyboard.press('Enter');
    await expect(field).toHaveCount(0);
    await expect(app.button('論文')).toBeVisible();
  });
});
