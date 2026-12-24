// 복사 — Word 표와 Excel에 붙였을 때 칸이 맞는지는 클립보드에 실제로 들어간 내용으로만 알 수 있다
import { EXAMPLE, expect, t, test } from './app.ts';

// WebKit과 Firefox는 테스트끼리 클립보드를 같이 쓴다. 앞 테스트가 복사해 둔 것을 보고 통과하지 않게
test.beforeEach(({ app }) => app.setClipboard('다른 글'));

test('결과를 고르면 칸을 탭으로 나눠 복사하고, 이어서 Ctrl+C를 눌러도 같다', async ({ app }) => {
  await app.open();
  await app.input.fill('민아가 밥을 먹었다');
  await expect(app.output).toHaveValue('minaka papul mekessta');

  await app.output.press('ControlOrMeta+a');
  await app.expectClipboard('minaka\tpapul\tmekessta');

  await app.setClipboard('다른 글');
  await app.output.press('ControlOrMeta+c');
  await app.expectClipboard('minaka\tpapul\tmekessta');
});

test('결과를 모두 고르면 글쇠를 떼기 전에 복사된다', async ({ app, page }) => {
  await app.open();
  await app.input.fill('민아가 밥을 먹었다');
  await app.output.focus();
  // Safari는 Cmd를 누르고 있는 동안 A를 떼도 알리지 않고, A보다 Ctrl을 먼저 떼는 때도 있다
  await page.keyboard.down('ControlOrMeta');
  await page.keyboard.down('a');
  await app.expectClipboard('minaka\tpapul\tmekessta');
});

test('복사 버튼은 글로스와 번역이 있으면 표로, LaTeX와 Markdown은 보이는 그대로 복사한다', async ({ app }) => {
  await app.open();
  await app.writeExample();
  await app.switch(t.labelExampleNum).click();
  const table = [
    '(1)\t나는\t밥을\t먹었다',
    '\tnanun\tpapul\tmekessta',
    '\t1SG-TOP\trice-ACC\teat-PST-DECL',
    `\t‘${EXAMPLE.translation}’`,
  ].join('\n');
  await app.button(t.copyBtn).click();
  await app.expectClipboard(table);
  await app.setClipboard('다른 글');
  await app.output.press('ControlOrMeta+a'); // 결과를 모두 골라도 같다
  await app.expectClipboard(table);

  for (const [format, mark] of [['LaTeX', /\\gll/], ['Markdown', /\|---\|/]] as const) {
    await app.choice(format).click();
    await expect(app.output).toHaveValue(mark);
    await app.button(t.copyBtn).click();
    await app.expectClipboard(await app.output.inputValue());
  }
});

test('나란히 보기의 예문을 누르면 그 예문만 복사한다 — 번호는 첫 줄에만 붙고 열이 맞는다', async ({ app }) => {
  await app.open();
  await app.input.fill('민아가 밥을 먹었다\n철수가 갔다');
  await app.switch(t.labelExampleNum).click();
  await app.word('chelswuka').click();
  await app.expectClipboard('(2)\t철수가\t갔다\n\tchelswuka\tkassta');
});

test('나란히 보기에서 드래그해 고르면 예문을 복사하지 않고, 고른 글자를 Ctrl+C로 복사할 수 있다', async ({ app, page }) => {
  await app.open();
  await app.input.fill('민아가 밥을 먹었다');
  const box = (await app.word('mekessta').boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 1, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, y, { steps: 5 });
  await page.mouse.up();

  await page.keyboard.press('ControlOrMeta+c');
  await app.expectClipboard('mekessta');
  await expect(app.toast(t.copied)).toHaveCount(0);
});
