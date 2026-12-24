// 공유 링크 — 만든 사람과 받은 사람의 브라우저가 다르다
import { expect, t, test } from './app.ts';

test('링크를 받은 사람에게 글로스, 번역, 고친 단어가 그대로 보인다', async ({ app, newVisitor }) => {
  await app.open();
  await app.choice('Yale → 한글').click();
  await app.input.fill('cenyek-ey kassta');
  await app.fix('전역에', '저녁에'); // 만든 사람의 사전에만 있다
  await app.switch(t.labelGloss).click();
  await app.gloss('kassta').fill('go-PST-DECL');
  await app.translation('cenyek-ey kassta').fill('I went in the evening.');
  await expect(app.output).toHaveValue(/저녁에 +갔다/);

  const friend = await newVisitor();
  await friend.page.goto(await app.share());
  await expect(friend.output).toHaveValue(await app.output.inputValue());
  await expect(friend.gloss('kassta')).toHaveValue('go-PST-DECL');
  await expect(friend.translation('cenyek-ey kassta')).toHaveValue('I went in the evening.');
});

test('링크의 설정은 그 탭에만 적용되고, 다음에 여는 탭은 내 설정 그대로다', async ({ app, newVisitor }) => {
  const sender = await newVisitor();
  await sender.open();
  await sender.choice('Yale → 한글').click();
  await sender.choice('LaTeX').click();
  await sender.switch(t.labelKeepHyphens).click();
  await sender.input.fill('mek-ta');
  await expect(sender.output).toHaveValue(/먹-다/);

  await app.page.goto(await sender.share());
  const shared = await sender.output.inputValue();
  await expect(app.output).toHaveValue(shared);
  await app.page.reload();
  await expect(app.output).toHaveValue(shared);

  const tab = await app.newTab();
  await expect(tab.choice('한글 → Yale')).toBeChecked();
  await expect(tab.choice('Plain')).toBeChecked();
  await tab.choice('Yale → 한글').click();
  await expect(tab.switch(t.labelKeepHyphens)).not.toBeChecked();
});

test('받은 글을 고치고 새로고침하면 고친 글이 남고, 링크를 새로 열면 원래 글이다', async ({ app, page, newVisitor }) => {
  const sender = await newVisitor();
  await sender.open();
  await sender.input.fill('받은 글');
  const url = await sender.share();

  await page.goto(url);
  await expect(app.input).toHaveValue('받은 글');
  await app.input.fill('받은 글을 고쳤다');
  await page.reload();
  await expect(app.input).toHaveValue('받은 글을 고쳤다');

  const tab = await app.newTab();
  await tab.page.goto(url);
  await expect(tab.input).toHaveValue('받은 글');
});
