// 화면 — 언어, 밝기, 휴대전화
import pkg from '../../package.json' with { type: 'json' };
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

test('고른 형식에서 쓰이지 않는 스위치는 까닭을 알리고, 눌러도 설정이 바뀌지 않는다', async ({ app, page }) => {
  const numbers = app.switch(t.labelExampleNum);
  const tabs = app.switch(t.labelTabCopy);
  const reason = page.getByRole('tooltip');
  await app.open();
  await app.input.fill('물');
  await expect(numbers).toBeEnabled();
  await expect(tabs).toBeEnabled();

  await app.choice('LaTeX').click();
  await expect(numbers).toBeDisabled();
  await expect(tabs).toBeDisabled();
  await expect(tabs).toHaveAccessibleDescription(t.tabCopyUnused);
  await numbers.hover();
  await expect(reason).toHaveText(t.numberedUnused);
  await page.mouse.down(); // 눌러도 까닭은 사라지지 않는다
  await page.mouse.up();
  await expect(reason).toHaveText(t.numberedUnused);
  await expect(numbers).not.toBeChecked();
  await app.input.click();
  await expect(reason).toHaveCount(0);
  await numbers.focus(); // 키보드로도 닿는다
  await expect(reason).toHaveText(t.numberedUnused);
  await page.keyboard.press('Space');
  await expect(numbers).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(reason).toHaveCount(0);

  await app.choice('Markdown').click();
  await expect(tabs).toBeDisabled();
  await expect(numbers).toBeEnabled();
  await numbers.click();
  await expect(app.output).toHaveValue(/\(1\)/);
  await app.choice('LaTeX').click();
  await expect(numbers).toBeChecked(); // 켜 둔 것은 그대로 남는다
  await app.choice('Plain').click();
  await expect(tabs).toBeEnabled();
  await expect(app.output).toHaveValue('(1) mul');
});

test('화면 맨 아래에 논문에 적을 버전이 보인다', async ({ app, page }) => {
  await app.open();
  await expect(page.getByRole('contentinfo')).toContainText(`Version ${pkg.version} · How to cite`);
});

test('화면에 다른 언어의 글자가 섞이지 않는다', async ({ app }) => {
  await app.open();
  await app.choice('Yale → 한글').click();
  await app.input.fill('mek-nun');
  await expect(app.output).toHaveValue('먹는');
  await app.button(t.copyBtn).click();
  const tab = await app.newTab(); // 입력과 알림은 없고 변환 기록은 있는 화면

  // 보이는 글자와, 입력란의 안내·읽어 주는 이름·풍선 도움말에서 찾는다
  const find = (letters: string): Promise<string[]> =>
    tab.page.evaluate((letters) => {
      const attributes = ['placeholder', 'aria-label', 'title'].flatMap((name) =>
        [...document.querySelectorAll(`[${name}]`)].map((el) => el.getAttribute(name)),
      );
      return [document.body.innerText, ...attributes].join('\n').match(new RegExp(letters, 'g')) ?? [];
    }, letters);

  const languages = [
    { text: t, others: '[가-힣]+', allowed: ['한글', '한국어', '그러므로'] },
    { text: ko, others: '[ぁ-ヿ一-鿿]+', allowed: ['日本語'] },
  ];
  for (const { text, others, allowed } of languages) {
    const found: string[] = [];
    for (const direction of ['한글 → Yale', 'Yale → 한글']) {
      await tab.choice(direction).click();
      found.push(...(await find(others)));
    }
    for (const [open, title] of [[text.openDict, text.ttlDict], [text.openHist, text.ttlHist], [text.openRef, text.ttlRef]]) {
      await tab.button(open).click();
      await expect(tab.page.getByRole('dialog', { name: title })).toBeVisible();
      found.push(...(await find(others)));
      await tab.page.keyboard.press('Escape');
    }
    expect(found.filter((word) => !allowed.includes(word))).toEqual([]);
    await tab.button(text.langToggle).click();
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
    const copied = await app.readClipboard();
    expect(copied.split('\n')[0]).toBe(line.replaceAll(' ', '\t'));
  });
});
