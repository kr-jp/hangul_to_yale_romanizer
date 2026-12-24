// Yale → 한글 — 빈도 데이터를 내려받아 쓰고, 단어를 눌러 고치고, 긴 글은 Worker가 변환한다
import { expect, t, test } from './app.ts';

// 30,000자가 넘는 글 — Worker가 변환한다
const repeat = (text: string) => Array(1_000).fill(text).join('\n');

test.beforeEach(async ({ app }) => {
  await app.open();
});

test('빈도 데이터를 받지 못하면 틀린 결과 대신 알림이 나오고, 다시 시도하면 변환된다', async ({ app, page }) => {
  let isOffline = true;
  await page.route(/syllable-freq/, (route) => (isOffline ? route.abort() : route.continue()));
  await app.choice('Yale → 한글').click();
  await app.input.fill('cenelul mannassta');
  await expect(page.getByRole('alert')).toContainText(t.freqFailed);
  await expect(app.output).toHaveValue('');

  isOffline = false;
  await app.button(t.retry).click();
  await expect(app.output).toHaveValue('저널을 만났다');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('데이터를 받는 동안에는 변환 중이라고 알린다', async ({ app, page }) => {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(/syllable-freq/, async (route) => {
    await arrived;
    await route.continue();
  });
  await app.choice('Yale → 한글').click();
  await app.input.fill('cenelul mannassta');
  await expect(page.getByText(t.converting)).toBeVisible();
  await expect(app.output).toHaveValue('');

  arrive();
  await expect(app.output).toHaveValue('저널을 만났다');
  await expect(page.getByText(t.converting)).toHaveCount(0);
});

test('글을 넣는 바로 그 순간에 데이터가 도착해도 글이 사라지지 않는다', async ({ app, page }) => {
  // Safari의 엔진에서 드물게 일어나는 순서를 만든다: 브라우저가 input을 알리는 도중에, 앱이 그것을 받기 전에 내려받기가 끝난다
  await page.evaluate(() => {
    const { json } = Response.prototype;
    Response.prototype.json = async function () {
      const data = await json.call(this);
      const input = new Promise((resolve) => window.addEventListener('input', resolve, { capture: true, once: true }));
      document.documentElement.dataset.held = 'true';
      await input;
      return data;
    };
  });
  await app.choice('Yale → 한글').click();
  await expect(page.locator('html')).toHaveAttribute('data-held', 'true'); // 데이터는 왔고 입력을 기다린다
  await app.input.fill('cenelul mannassta');
  await expect(app.output).toHaveValue('저널을 만났다');
  await expect(app.input).toHaveValue('cenelul mannassta');
});

test('키보드로 고친 단어는 사전에 기억되어, 새로고침한 뒤에도 새 탭에서도 쓰인다', async ({ app, page }) => {
  await app.choice('Yale → 한글').click();
  await app.input.fill('cenyek-ey kassta');
  await app.word('전역에').press('Enter');
  const field = page.getByLabel(t.editLabel);
  await field.fill('저녁에');
  await field.press('Enter');
  await expect(app.output).toHaveValue('저녁에 갔다');

  await page.reload();
  await expect(app.output).toHaveValue('저녁에 갔다');
  const tab = await app.newTab();
  await tab.input.fill('cenyek');
  await expect(tab.output).toHaveValue('저녁');
});

test('두 탭에서 고친 단어가 서로 지워지지 않는다', async ({ app }) => {
  await app.choice('Yale → 한글').click();
  const other = await app.newTab();
  await app.input.fill('cenyek-ey mul');
  await other.input.fill('cenyek-ey mul');
  await app.fix('전역에', '저녁에');
  await expect(other.output).toHaveValue('저녁에 물');
  await other.fix('물', '믈');
  await expect(app.output).toHaveValue('저녁에 믈');
});

test('틀리기 쉬운 단어에만 점선 밑줄이 붙고, 고치면 실선이 된다', async ({ app }) => {
  await app.choice('Yale → 한글').click();
  await app.input.fill('Mina-nun aphu-n Mali-lul manna-ss-ta');
  await expect(app.word('미나는')).toHaveCSS('text-decoration-style', 'dotted');
  // 하이픈 옆 조각의 목록(빈도 데이터의 h)도 받아서 쓴다 — 없으면 앞은, 말이를
  for (const word of ['아픈', '마리를']) await expect(app.word(word)).toHaveCSS('text-decoration-line', 'none');

  await app.fix('미나는', '민아는');
  await expect(app.word('민아는')).toHaveCSS('text-decoration-line', 'underline');
  await expect(app.word('민아는')).toHaveCSS('text-decoration-style', 'solid');
});

test("'='로 나눈 단어도 눌러서 고치고, 경계 기호를 남기면 원문의 기호대로 나온다", async ({ app }) => {
  await app.choice('Yale → 한글').click();
  await app.input.fill('Mina=nun haksayng=i-pnita');
  await expect(app.output).toHaveValue('미나는 학생입니다');
  await app.fix('미나는', '민아는');
  await expect(app.output).toHaveValue('민아는 학생입니다');
  await app.switch(t.labelKeepHyphens).click();
  await expect(app.output).toHaveValue('민아=는 학생=이-ㅂ니다');
});

test('후보를 두 번 누르면 바로 바뀌고, Escape로 닫으면 그대로다', async ({ app, page }) => {
  await app.choice('Yale → 한글').click();
  await app.input.fill('mul-i issta');
  await expect(app.output).toHaveValue('물이 있다');
  await app.word('물이').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(app.word('물이')).toBeFocused();

  await app.word('물이').click();
  await page.getByRole('dialog').getByRole('button', { name: '믈이' }).dblclick();
  await expect(app.output).toHaveValue('믈이 있다');
});

test('긴 글은 Worker가 변환하고, 결과는 짧은 글과 같다', async ({ app, page }) => {
  // 빈도 데이터(cenelul → 저널을, aphu-n → 아픈)와 줄머리의 번호(a., b.)가 있어야 맞게 나오는 글 — 모두 Worker에 넘어갔는지 본다
  const text = '(1) a. cenelul mannassta.\n    b. aphu-n salam.';
  const result = '(1) a. 저널을 만났다.\n    b. 아픈 사람.';
  await app.choice('Yale → 한글').click();
  await app.input.fill(text);
  await expect(app.output).toHaveValue(result);
  expect(page.workers()).toHaveLength(0);

  await app.paste(repeat(text));
  await expect(app.output).toHaveValue(repeat(result), { timeout: 15_000 });
  expect(page.workers()).toHaveLength(1);
});

test('긴 글을 고친 뒤 다시 변환하는 동안에는 이전 결과를 복사하지 않는다', async ({ app, page }) => {
  await app.paste(repeat('민아가 어제 도서관에서 빌린 책을 끝까지 모두 읽었다고 했다'));
  await expect(app.output).toHaveValue(/^minaka .+ hayssta$/s, { timeout: 15_000 });

  // 시간을 멈춰, 고친 글의 변환이 시작되지 않은 채로 둔다
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  await app.paste(repeat('철수가 어제 도서관에서 빌린 책을 끝까지 모두 읽었다고 했다'));
  await app.setClipboard('그대로');
  await app.button(t.copyBtn).click();
  await page.clock.runFor(1); // 알림이 나올 만큼만
  await expect(app.toast(t.convertingWait)).toBeVisible();
  await app.expectClipboard('그대로');

  await page.clock.resume();
  await expect(app.output).toHaveValue(/^chelswuka .+ hayssta$/s, { timeout: 15_000 });
  await app.button(t.copyBtn).click();
  await app.expectClipboard((await app.output.inputValue()).replaceAll(' ', '\t'));
});
