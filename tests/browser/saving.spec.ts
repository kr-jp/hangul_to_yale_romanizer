// 저장 — 새로고침, 새 탭, 변환 기록, 파일로 내려받기. 글로스는 손으로 단 것이라 잃으면 되살릴 수 없다
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright/test';
import { EXAMPLE, expect, t, test } from './app.ts';

test('글로스와 번역을 쓰자마자 새로고침해도 그대로 남는다', async ({ app, page }) => {
  await app.open();
  await app.writeExample();
  await page.reload();
  await app.expectExample();
});

test('낱말을 끼워 넣거나 되돌려도 글로스는 제 단어에 남는다', async ({ app, page }) => {
  await app.open();
  await app.writeExample();
  await page.reload(); // 한 번에 되돌리는 양은 브라우저가 정한다 — 되돌릴 것이 아래에서 치는 낱말뿐이게
  await app.input.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(3, 3); // '밥을' 앞
  });
  await page.keyboard.type('맛있는 ');
  await expect(app.input).toHaveValue('나는 맛있는 밥을 먹었다');
  await expect(app.gloss('맛있는')).toHaveValue('');
  await expect(app.gloss('밥을')).toHaveValue(EXAMPLE.glosses.밥을);
  await expect(app.gloss('먹었다')).toHaveValue(EXAMPLE.glosses.먹었다);

  for (let i = 0; i < 10 && (await app.input.inputValue()) !== EXAMPLE.line; i++) {
    await page.keyboard.press('ControlOrMeta+z');
  }
  await app.expectExample();
});

test('새 탭은 빈 입력에, 마지막으로 고른 설정으로 열린다', async ({ app }) => {
  await app.open();
  await app.switch(t.labelLabial).click();
  await app.switch(t.labelTabCopy).click();
  await app.choice('Markdown').click();
  await app.input.fill('물');
  await expect(app.output).toHaveValue(/\| mwul \|/);

  const tab = await app.newTab();
  await expect(tab.input).toHaveValue('');
  await expect(tab.switch(t.labelTabCopy)).not.toBeChecked();
  await tab.input.fill('물');
  await expect(tab.output).toHaveValue(/\| mwul \|/);
});

test('변환 기록에서 글로스와 번역까지 복원한다', async ({ app }) => {
  await app.open();
  await app.writeExample();
  await app.button(t.copyBtn).click(); // 결과를 쓰면 바로 기록된다

  const tab = await app.newTab();
  await tab.button(t.openHist).click();
  await tab.page.getByRole('dialog').getByRole('button', { name: t.histRestore }).click();
  await tab.expectExample();
});

test('변환 기록에는 기본값과 다른 표기 설정만 적힌다', async ({ app, page }) => {
  await app.open();
  await app.input.fill('물');
  await app.button(t.copyBtn).click();
  await app.input.fill(''); // 빈 입력은 기록되지 않는다 — 설정을 고르는 동안 자동으로 기록되는 것이 없게
  await app.switch(t.labelLabial).click();
  await app.switch(t.labelSep).click();
  await app.button('·').click();
  await app.input.fill('무릎');
  await app.button(t.copyBtn).click();

  await app.button(t.openHist).click();
  const history = page.getByRole('dialog');
  await expect(history.getByRole('button', { name: t.histRestore })).toHaveCount(2);
  await expect(history.getByText(t.histLabialOff)).toHaveCount(1);
  await expect(history.getByText(t.histSep.split('{s}')[0])).toHaveText([t.histSep.replace('{s}', '·')]);
});

test('변환 기록에 태그를 붙여 두고 찾는다', async ({ app, page }) => {
  await app.open();
  for (const line of ['나는 밥을 먹었다', '책이 많다']) {
    await app.input.fill(line);
    await app.button(t.copyBtn).click();
  }
  await app.button(t.openHist).click();
  const history = page.getByRole('dialog');
  const addTag = history.getByRole('button', { name: t.histAddTag }).first(); // 맨 위는 마지막 기록
  const field = history.getByLabel(t.addTagPrompt);

  // Esc는 적던 태그만 버리고 변환 기록은 열어 둔다
  await addTag.click();
  await page.keyboard.type('버린 태그');
  await page.keyboard.press('Escape');
  await expect(addTag).toBeFocused();

  await page.keyboard.press('Enter');
  await page.keyboard.type('論文');
  await page.keyboard.press('Enter');
  await expect(field).toHaveCount(0);

  // 다른 곳을 눌러도 적던 태그가 붙는다
  await addTag.click();
  await page.keyboard.type('존재문');
  await history.getByText('나는 밥을 먹었다').click();
  await expect(field).toHaveCount(0);

  await page.reload();
  await app.button(t.openHist).click();
  await expect(history.getByRole('button', { name: t.histRestore })).toHaveCount(2);
  await expect(app.button('버린 태그')).toHaveCount(0);
  for (const tag of ['論文', '존재문']) {
    await app.button(tag).click();
    await expect(history.getByRole('button', { name: t.histRestore })).toHaveCount(1);
    await expect(history.getByText('책이 많다')).toBeVisible();
  }
});

test('내려받은 결과와 백업에 보이는 내용이 그대로 들어 있다', async ({ app, page }) => {
  await app.open();
  await app.writeExample();
  const result = await download(page, () => app.button(t.labelDownload).click());
  expect(result.name).toMatch(/^yale-h2y-.+\.txt$/);
  expect(result.text).toBe(await app.output.inputValue());

  const backup = await download(page, () => app.button(t.labelBackup).click());
  expect(backup.name).toMatch(/^yale-backup-.+\.json$/);
  expect(JSON.parse(backup.text)).toMatchObject({
    input: EXAMPLE.line,
    output: result.text,
    glosses: { [EXAMPLE.line]: Object.values(EXAMPLE.glosses) },
    translations: { [EXAMPLE.line]: EXAMPLE.translation },
  });
});

async function download(page: Page, start: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent('download'), start()]);
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
}
