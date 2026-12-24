// 브라우저 테스트가 함께 쓰는 것 — 앱을 열고, 화면에서 찾고, 클립보드와 파일을 다룬다
import { expect, test as base, type BrowserContext, type Locator, type Page } from 'playwright/test';
import messages from '../../src/i18n/messages.json' with { type: 'json' };

export { expect };

// 화면의 문구는 messages.json의 키로 찾는다 — 문구를 다듬어도 테스트가 깨지지 않게. 처음 여는 앱은 일본어다
export const t = messages.ja;
export const ko = messages.ko;

// 글로스와 번역을 단 예문 하나 — 새로고침, 기록, 되돌리기 뒤에도 그대로인지 여러 테스트가 본다
export const EXAMPLE = {
  line: '나는 밥을 먹었다',
  glosses: { 나는: '1SG-TOP', 밥을: 'rice-ACC', 먹었다: 'eat-PST-DECL' },
  translation: 'I ate rice.',
};

export class App {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  // ── 열기 ──
  async open() {
    await this.page.goto('/');
  }

  // 같은 브라우저의 새 탭 (설정과 기록은 같이 쓰고, 입력은 탭마다 따로다)
  async newTab(): Promise<App> {
    const app = new App(await this.page.context().newPage());
    await app.open();
    return app;
  }

  // ── 찾기 ──
  get input() {
    return this.page.locator('#input');
  }

  get output() {
    return this.page.locator('#output');
  }

  button(name: string) {
    return this.page.getByRole('button', { name, exact: true });
  }

  switch(name: string) {
    return this.page.getByRole('switch', { name, exact: true });
  }

  // 변환 방향(한글 → Yale, Yale → 한글)과 출력 형식(Plain, LaTeX, Markdown)
  choice(name: string) {
    return this.page.getByRole('radio', { name, exact: true });
  }

  // 나란히 보기의 단어 (윗줄과 아랫줄)
  word(text: string) {
    return this.page.getByRole('region', { name: t.ttlInterlinear }).getByText(text, { exact: true });
  }

  gloss(word: string) {
    return this.page.getByLabel(`${t.glossPlaceholder}: ${word}`, { exact: true });
  }

  translation(line: string) {
    return this.page.getByLabel(`${t.translationPlaceholder}: ${line}`, { exact: true });
  }

  toast(text: string) {
    return this.page.locator('[data-sonner-toast]').filter({ hasText: text });
  }

  // ── 하기 ──
  async writeExample() {
    await this.input.fill(EXAMPLE.line);
    await this.switch(t.labelGloss).click();
    for (const [word, gloss] of Object.entries(EXAMPLE.glosses)) await this.gloss(word).fill(gloss);
    await this.translation(EXAMPLE.line).fill(EXAMPLE.translation);
  }

  // 나란히 보기의 단어를 눌러 고친다 (Yale → 한글)
  async fix(word: string, hangul: string) {
    await this.word(word).click();
    await this.page.getByLabel(t.editLabel).fill(hangul);
    await this.button(t.editApply).click();
  }

  async expectExample() {
    await expect(this.input).toHaveValue(EXAMPLE.line);
    for (const [word, gloss] of Object.entries(EXAMPLE.glosses)) await expect(this.gloss(word)).toHaveValue(gloss);
    await expect(this.translation(EXAMPLE.line)).toHaveValue(EXAMPLE.translation);
  }

  // 파일을 입력란에 끌어다 놓는다
  async drop(content: string | Buffer, name = 'example.txt', type = 'text/plain') {
    const file = { bytes: [...Buffer.from(content)], name, type };
    const dataTransfer = await this.page.evaluateHandle(({ bytes, name, type }) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], name, { type }));
      return data;
    }, file);
    await this.input.dispatchEvent('drop', { dataTransfer });
  }

  // 입력을 모두 골라 바꿔 붙인다. 긴 글은 fill이 줄마다 느려져서 이렇게 넣는다
  async paste(text: string) {
    await this.setClipboard(text);
    await this.input.press('ControlOrMeta+a');
    await this.input.press('ControlOrMeta+v');
  }

  async setClipboard(text: string) {
    const pad = await this.pad();
    await pad.evaluate((el: HTMLTextAreaElement, text) => {
      el.value = text;
      el.select();
    }, text);
    await pad.press('ControlOrMeta+c');
  }

  async readClipboard(): Promise<string> {
    const pad = await this.pad();
    await pad.fill('');
    await pad.press('ControlOrMeta+v');
    return pad.inputValue();
  }

  // 복사는 조금 뒤에 끝날 수 있어 그때까지 기다린다
  async expectClipboard(text: string) {
    await expect.poll(() => this.readClipboard()).toBe(text);
  }

  // 클립보드는 앱 밖의 빈 페이지에서 실제로 복사하고 붙여 넣어 다룬다. 권한을 미리 주지 않으므로 앱의 복사도
  // 사람이 쓸 때와 같은 조건(무언가를 누른 직후에만 된다)에서 시험된다
  private padField?: Promise<Locator>;

  private pad(): Promise<Locator> {
    this.padField ??= (async () => {
      const page = await this.page.context().newPage();
      await page.setContent('<textarea></textarea>');
      return page.locator('textarea');
    })();
    return this.padField;
  }

  // URL 공유 버튼이 만든 링크
  async share(): Promise<string> {
    await this.button(t.labelShare).click();
    await expect(this.toast(t.shareCopied)).toBeVisible();
    return this.readClipboard();
  }
}

const FONTS = /fonts\.(googleapis|gstatic)\.com/;

// 글꼴은 네트워크에서 받지 않는다. 테스트가 끝나면 그동안 페이지 오류가 없었는지 본다
async function watch(context: BrowserContext): Promise<() => void> {
  const errors: string[] = [];
  context.on('weberror', (e) => errors.push(e.error().stack ?? String(e.error())));
  context.on('console', (m) => {
    // 받지 못했다는 알림은 오류로 치지 않는다 — 글꼴이거나, 테스트가 일부러 막은 것이다
    const isNetwork = m.text().startsWith('Failed to load resource') || FONTS.test(m.text());
    if (m.type() === 'error' && !isNetwork) errors.push(m.text());
  });
  await context.route(FONTS, (route) => route.abort());
  return () => expect(errors, '페이지 오류').toEqual([]);
}

export const test = base.extend<{ app: App; newVisitor: () => Promise<App> }>({
  app: async ({ context, page }, use) => {
    const check = await watch(context);
    await use(new App(page));
    check();
  },
  // 저장된 것이 아무것도 없는 다른 사람의 브라우저
  newVisitor: async ({ browser }, use) => {
    const visits: { context: BrowserContext; check: () => void }[] = [];
    await use(async () => {
      const context = await browser.newContext();
      visits.push({ context, check: await watch(context) });
      return new App(await context.newPage());
    });
    for (const { context, check } of visits) {
      await context.close();
      check();
    }
  },
});
