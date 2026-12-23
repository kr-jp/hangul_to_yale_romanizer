// 화면 — 언어, 밝기, 휴대전화
import { expect, ko, t, test } from './app.ts';

test('화면 언어와 어두운 화면은 새로고침한 뒤에도 그대로다', async ({ app, page }) => {
  await app.open();
  await app.button(t.langToggle).click();
  await app.button(ko.toggleTheme).click();
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(app.button(ko.copyBtn)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  }
});

test.describe('휴대전화', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('긴 예문도 화면 폭을 넘지 않고, 누르면 복사된다', async ({ app, page }) => {
    await app.open();
    const line = '민아가 어제 저녁에 도서관에서 친구에게 빌린 책을 끝까지 읽었다고 말했다';
    await app.input.fill(line);
    await app.switch(t.labelGloss).tap();
    await app.gloss('민아가').fill('Mina-NOM');
    // window.innerWidth와 비교하면 안 된다 — 넘치면 화면이 축소되어 그 값도 같이 커진다
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

    await app.word('민아가').tap();
    await expect(app.toast(t.copied)).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.split('\n')[0]).toBe(line.replaceAll(' ', '\t'));
  });
});
