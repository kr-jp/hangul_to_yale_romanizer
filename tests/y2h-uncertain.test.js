// 점선 밑줄의 기준 (src/converter/y2h.js isUncertain) — 틀리기 쉬운 어절에만 붙는다 (2026-12-23)
// 예전에는 후보가 둘 이상이면 모두 붙어(하이픈이 없으면 어절의 72~77%) 어디를 확인해야 할지 알 수 없었다
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isUncertain, parseYaleWordCandidates, setFrequencyData } from '../src/converter/y2h.js';

const data = JSON.parse(readFileSync(new URL('../data/syllable-freq.json', import.meta.url), 'utf8'));
const gap = (word) => {
  const [first, second] = parseYaleWordCandidates(word);
  return first.score - second.score;
};

describe('틀리기 쉬운 어절', () => {
  before(() => setFrequencyData({ syllable: data.u, bigram: data.b, word: data.w, piece: data.h, whole: data.a }));
  after(() => setFrequencyData({}));

  test('1·2위 후보의 점수 차가 작으면 붙는다 — 여러/열어, 적이/저기, 전역에/저녁에, 미나는/민아는', () => {
    for (const word of ['yele', 'ceki', 'cenyek-ey', 'Mina-nun']) assert.equal(isUncertain(word), true, word);
  });

  test('1위가 뚜렷하면 붙지 않는다. 눌렀을 때의 후보는 그대로 나온다', () => {
    for (const word of ['mul', 'cenel-ul', 'senmul-ul', 'ilehkey', 'haksayng-i-pnita']) {
      assert.ok(parseYaleWordCandidates(word).length > 1, word);
      assert.equal(isUncertain(word), false, word);
    }
  });

  test('하이픈이 없으면, 점수 차가 작아도 1위만 단어 목록에 있을 때는 붙지 않는다 — 드라마/들아마, 많이/만히', () => {
    for (const word of ['tulama', 'manhi']) {
      assert.ok(gap(word) < 3, word);
      assert.equal(isUncertain(word), false, word);
    }
  });

  test('하이픈이 있으면 조각의 목록으로 정한다 — 한쪽만 쓰이면 붙지 않고(아픈, 많고), 둘 다 쓰이면 붙는다(노리는/놀이는)', () => {
    for (const word of ['aphu-n', 'manh-ko', 'tulama-lul', 'iss-eyo', 'cwuki-ko', 'cwuki-ka']) assert.equal(isUncertain(word), false, word);
    for (const word of ['noli-nun', 'tuli-ess-ta', 'cenyek-un']) assert.equal(isUncertain(word), true, word);
  });

  test("문장부호가 붙거나 '-'를 남기게 해도 같다", () => {
    for (const word of ['ceki', 'aphu-n', 'cenyek-ey', 'tulama', 'iss-eyo', 'ka-ss-ta', 'pwa-ss-eyo']) {
      const expected = isUncertain(word);
      for (const shown of [word, `${word}.`, `(${word})`, `‘${word},`]) {
        assert.equal(isUncertain(shown), expected, shown);
        assert.equal(isUncertain(shown, { keepHyphens: true }), expected, `${shown} (- 표시)`);
      }
    }
  });

  test('후보가 하나면 붙지 않는다 — 기호·숫자·약어·번호·자음 어미', () => {
    for (const word of ['', '...', '2001', '(1a)', 'IP', '-(u)n', 'ka-ss-ta']) assert.equal(isUncertain(word), false, word);
  });

  test('사용자 사전으로 고친 어절은 다시 묻지 않는다', () => {
    const dict = { segment: new Map([['mina', '민아']]), whole: new Map([['ceki', '저기']]) };
    assert.equal(isUncertain('Mina-nun'), true);
    assert.equal(isUncertain('Mina-nun', { dict }), false);
    assert.equal(isUncertain('ceki', { dict }), false);
  });
});

test('빈도 데이터를 받기 전에는 붙지 않는다', () => {
  assert.equal(isUncertain('ceki'), false);
});
