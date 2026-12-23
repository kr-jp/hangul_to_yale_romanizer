// 파일 끌어다 놓기 — 인코딩은 브라우저마다 있는 해독기에 기대고, 되돌리기는 브라우저의 실행 취소와 함께 움직인다
import { expect, t, test } from './app.ts';

// '민아가 펲시를 마셨다.' — 펲은 EUC-KR에 없고 CP949에만 있다 (Node의 해독기는 읽지 못한다)
const CP949 = Buffer.from('b9cebec6b0a120bc84bdc3b8a620b8b6bcccb4d92e', 'hex');
// '日本語の文章です。'
const SHIFT_JIS = Buffer.from('93fa967b8cea82cc95b68fcd82c582b78142', 'hex');

test('CP949로 저장한 한글 파일을 바르게 읽고, 그렇게 읽었다고 알린다', async ({ app }) => {
  await app.open();
  await app.drop(CP949);
  await expect(app.input).toHaveValue('민아가 펲시를 마셨다.');
  await expect(app.toast(t.fileCp949)).toBeVisible();
});

test('파일이 덮어쓴 입력은 알림의 버튼으로 글로스와 번역까지 돌아온다', async ({ app }) => {
  await app.open();
  await app.writeExample();
  await app.drop('파일의 글');
  await expect(app.input).toHaveValue('파일의 글');
  await app.toast(t.fileReplaced).getByRole('button', { name: t.undo }).click();
  await app.expectExample();
  await expect(app.toast(t.fileReplaced)).toHaveCount(0);
});

test('Ctrl+Z로도 돌아온다 — 불러온 글을 고쳤으면 고친 것부터', async ({ app, page }) => {
  await app.open();
  await app.writeExample();
  await app.drop('파일의 글');
  await expect(app.input).toHaveValue('파일의 글');
  await expect(app.input).toBeFocused();
  await page.keyboard.type('!');
  await expect(app.input).toHaveValue('파일의 글!');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(app.input).toHaveValue('파일의 글');
  await page.keyboard.press('ControlOrMeta+z');
  await app.expectExample();
});

test('인코딩을 알 수 없는 파일과 텍스트가 아닌 파일은 불러오지 않고 이유를 알린다', async ({ app }) => {
  await app.open();
  await app.input.fill('쓰던 글');
  await app.drop(SHIFT_JIS);
  await expect(app.toast(t.fileEncoding)).toBeVisible();
  await app.drop(Buffer.from('89504e470d0a1a0a', 'hex'), 'image.png', 'image/png');
  await expect(app.toast(t.fileNotText)).toBeVisible();
  await expect(app.input).toHaveValue('쓰던 글');
});

test('입력란 밖에 놓은 파일 때문에 앱이 사라지지 않는다', async ({ app, page }) => {
  await app.open();
  // 막지 않으면 브라우저가 그 파일을 열어 페이지가 바뀐다
  const blocked = await page.evaluate(() =>
    ['dragover', 'drop'].map((type) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['글'], 'example.txt'));
      return !document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
    }),
  );
  expect(blocked).toEqual([true, true]);
});
