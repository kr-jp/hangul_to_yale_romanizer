// 글로스 — 경계 기호가 원문과 다르면 알리되, 적는 데 방해하지 않고 출력도 바꾸지 않는다
import { expect, t, test } from './app.ts';

const count = (source: number, gloss: number) =>
  t.glossBoundaryCount.replace('{source}', String(source)).replace('{gloss}', String(gloss));

test.beforeEach(async ({ app }) => {
  await app.open();
  await app.input.fill('저-는 밥을 먹-었-다');
  await app.switch(t.labelGloss).click();
});

test('경계의 수가 다르면 칸을 떠날 때 알리고, 고치면 사라진다', async ({ app, page }) => {
  const field = app.gloss('먹-었-다');
  const note = page.getByRole('tooltip');
  await field.pressSequentially('eat-PST');
  await expect(field).toHaveAccessibleDescription(''); // 아직 적는 중
  await field.press('Tab');
  await expect(field).toHaveAccessibleDescription(count(2, 1));
  await expect(note).toHaveCount(0);

  // 까닭은 마우스를 올리거나 칸에 들어가면 보인다. 맞게 고치는 바로 그때 사라진다
  await field.hover();
  await expect(note).toHaveText(count(2, 1));
  await app.input.hover();
  await expect(note).toHaveCount(0);
  await field.press('End');
  await expect(note).toHaveText(count(2, 1));
  await field.pressSequentially('-DECL');
  await expect(field).toHaveValue('eat-PST-DECL');
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription('');
  await expect(note).toHaveCount(0);
});

test('까닭에 가려진 번역 칸도 한 번 눌러 쓸 수 있다', async ({ app, page }) => {
  const translation = app.translation('저-는 밥을 먹-었-다');
  await app.gloss('저-는').fill('1SG');
  await app.input.focus();
  await app.gloss('저-는').click();
  await expect(page.getByRole('tooltip')).toHaveText(count(1, 0));
  await translation.click({ position: { x: 40, y: 12 } });
  await expect(translation).toBeFocused();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
});

test('원문을 나누지 않은 단어는 알리지 않고, 알린 글로스도 적은 그대로 출력된다', async ({ app }) => {
  await app.gloss('밥을').fill('rice-ACC');
  await app.gloss('저-는').fill('1SG');
  await app.input.focus();
  await expect(app.gloss('밥을')).toHaveAccessibleDescription('');
  await expect(app.gloss('저-는')).toHaveAccessibleDescription(count(1, 0));
  await expect(app.output).toHaveValue('저-는 밥을 먹-었-다\nce-nun papul mek-ess-ta\n1SG rice-ACC ');
});
