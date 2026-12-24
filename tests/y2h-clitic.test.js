// 접어 경계 '=' (2026-12)
// Leipzig 규칙은 접어를 '='로 나눈다 (Mina=ka). 글자 사이에 있고 앞말에 모음이나 '-'가 있는 '='는 '-'와 똑같이 읽는다
// - 기본으로는 빼고, keepHyphens에서는 원문의 기호대로 남긴다. 후보 창과 사용자 사전에서도 '-'와 같다
// - 등호(n=12, m=n)와, 대화 전사에서 말이 바로 이어짐을 나타내는 어절 앞뒤의 '='(=ung, kulayse=)는 그대로 둔다
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { isUncertain, parseYaleWordCandidates, reverseConvert, setFrequencyData } from '../src/converter/y2h.js';
import { describeToken, dictFromJSON, isEditableToken, planCorrection } from '../src/lib/user-dict.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const opts = (extra = {}) => ({ sep: '', labial: true, keepHyphens: false, dict: null, ...extra });

before(() => {
  const data = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'syllable-freq.json'), 'utf8'));
  setFrequencyData({ syllable: data.u, bigram: data.b, word: data.w, piece: data.h, whole: data.a });
});
after(() => setFrequencyData({}));

describe('접어 경계를 읽는다', () => {
  test("기본으로는 빼고, '-'를 남기는 설정에서는 원문의 기호대로 남긴다", () => {
    for (const [yale, hangul, kept] of [
      ['Mina=ka chayk=ul ilk-ess-ta.', '미나가 책을 읽었다.', '미나=가 책=을 읽-었-다.'],
      ['na=n haksayng=i-pnita.', '난 학생입니다.', '나=ㄴ 학생=이-ㅂ니다.'],
      ['cip=eyse=nun, al.keyss.ta=ko', '집에서는, 알겠다고', '집=에서=는, 알겠다=고'],
      ['uysa=y-ess-ta kuleh-c=yo', '의사였다 그렇죠', '의사=였-다 그렇-ㅈ=요'], // 음절 가운데 놓인 경계
      ['-n=ke=ya', '-ㄴ거야', '-ㄴ=거=야'],
    ]) {
      assert.equal(reverseConvert(yale), hangul, yale);
      assert.equal(reverseConvert(yale, { keepHyphens: true }), kept, yale);
    }
  });

  test("'-'로 나눈 표기와 후보·점수·밑줄이 같다", () => {
    const same = (word, o) => JSON.stringify([parseYaleWordCandidates(word, o), isUncertain(word, o)]).replaceAll('=', '-');
    for (const word of ['Mina-nun', 'cenyek-ey-to', 'na-n', 'aphu-n', 'ha-nta-ko', 'ke-y', 'toy-c-yo', 'mwunec-ye', 'John-i', 'ka-NOM', 'na-n1']) {
      const clitic = word.replaceAll('-', '=');
      for (const o of [opts(), opts({ keepHyphens: true })]) assert.equal(same(clitic, o), same(word, o), clitic);
    }
  });

  test("등호와 어절 앞뒤의 '='는 그대로 둔다", () => {
    for (const [text, result] of [
      ['n=12', 'n=12'], ['N=20,', 'N=20,'], ['p=.05', 'p=.05'], ['(SE=0.57)', '(SE=0.57)'], ['m=n', 'm=n'], ['NP=ka', 'NP=가'],
      ['=ung', '=응'], ['kulayse=', '그래서='], ['=ka', '=가'], ['=(n)un', '=(ㄴ)은'], ['ka==na', '가==나'], ['ka = na', '가 = 나'],
    ]) {
      for (const keepHyphens of [false, true]) assert.equal(reverseConvert(text, { keepHyphens }), result, text);
    }
  });
});

describe('후보 창과 사용자 사전', () => {
  test("'='가 든 단어도 고칠 수 있다. 입력은 '-'로 나누든 '='로 나누든, 나누지 않든 같다", () => {
    assert.ok(isEditableToken('na=n'));
    assert.deepEqual(describeToken('(Mina=nun),', opts()), { yale: 'Mina=nun', prefill: '미나-는', hits: [] });
    for (const value of ['민아-는', '민아=는', '민아는']) {
      const plan = planCorrection('Mina=nun', value, opts());
      assert.deepEqual(plan.segment.add, [{ scope: 'segment', key: 'mina', value: '민아' }], value);
      assert.deepEqual(plan.whole.add, [{ scope: 'whole', key: 'mina=nun', value: '민아-는' }], value);
    }
    for (const value of ['미나-는', '미나=는', '미나는']) assert.equal(planCorrection('Mina=nun', value, opts()).kind, 'none', value);
  });

  test("구간 일치는 '-'와 '=' 모두에, 전체 일치는 적힌 표기에만 쓰인다", () => {
    const dict = dictFromJSON({ segment: { mina: '민아' }, whole: { 'ki=ka': '키-가', '=ka': '가', 'na=': '나' } });
    assert.deepEqual([...dict.whole.keys()], ['ki=ka']);
    const text = 'Mina=nun Mina-nun ki=ka ki-ka';
    assert.equal(reverseConvert(text, opts({ dict })), '민아는 민아는 키가 기가');
    assert.equal(reverseConvert(text, opts({ dict, keepHyphens: true })), '민아=는 민아-는 키=가 기-가');
  });
});
