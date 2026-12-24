// 나누지 않은 어절의 읽기 (빈도 데이터의 a, src/converter/y2h.js preferListed) (2026-12)
// 음절과 짧은 단어의 점수를 이어 붙이면 어절 전체로는 드문 읽기가 앞서는 일이 있었다: anipnita → 안입니다, issessumyen → 있어쓰면.
// 어절 전체의 빈도에서 다른 읽기보다 흔한 것을 목록으로 두고 맨 앞에 놓는다
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { convert } from '../src/converter/h2y.js';
import { isUncertain, parseYaleWordCandidates, reverseConvert, setFrequencyData } from '../src/converter/y2h.js';

const data = JSON.parse(readFileSync(new URL('../data/syllable-freq.json', import.meta.url), 'utf8'));
const use = (whole) => setFrequencyData({ syllable: data.u, bigram: data.b, word: data.w, piece: data.h, whole });
const SPELLINGS = [[true, true], [false, true], [false, false]]; // 양순음 뒤의 ㅜ를 u로 쓴 것과 wu로 쓴 것 × 설정

before(() => use(data.a));
after(() => setFrequencyData({}));

test('자주 쓰는 말', () => {
  for (const word of [
    '아닙니다', '아니에요', '아닙니까', '아니었다', '그러므로', '있었으면', '없었으면', '받으세요', '갑시다', '저녁을', '길을', '맛이',
    '돈이', '무너져', '지겨운', '드라마도', '여러가지',
  ]) {
    for (const [written, labial] of SPELLINGS) {
      const yale = convert(word, { labial: written });
      assert.equal(reverseConvert(yale, { labial }), word, yale);
    }
  }
  assert.equal(reverseConvert('(anipnita.) “Anieyyo!”'), '(아닙니다.) “아니에요!”');
});

test("'-'나 '.'으로 나눈 표기는 목록의 영향을 받지 않는다", () => {
  const words = ['an.ipnita', 'ani.pnita', 'an-ipnita', 'ani-pnita', '-ipnita', 'kil-ul', 'ki-lul', 'kil.ul', 'mwune-ci-', '-anipnita'];
  const read = () => words.map((w) => [parseYaleWordCandidates(w, { keepHyphens: true }), isUncertain(w)]);
  const withList = read();
  use(null);
  const without = read();
  use(data.a);
  assert.deepEqual(withList, without);
  assert.equal(reverseConvert('an.ipnita'), '안입니다');
});

test('다른 읽기도 그대로 고를 수 있고, 사용자 사전이 먼저다', () => {
  const readings = (w) => parseYaleWordCandidates(w).map((c) => c.hangul);
  assert.deepEqual(readings('anipnita').slice(0, 2), ['아닙니다', '안입니다']);
  use(null);
  const without = readings('anipnita');
  use(data.a);
  assert.deepEqual(readings('anipnita').sort(), without.sort());
  assert.equal(reverseConvert('anipnita', { dict: { segment: new Map([['anipnita', '안입니다']]), whole: new Map() } }), '안입니다');
});

test('점선 밑줄은 한쪽만 쓰이면 없고, 둘 다 쓰이면 남는다 — 저녁/전역, 길을/기를', () => {
  for (const word of ['anipnita', 'anieyyo', 'issessumyen']) assert.equal(isUncertain(word), false, word);
  for (const word of ['cenyek', 'kilul', 'pata']) assert.equal(isUncertain(word), true, word);
});

describe('빈도 데이터의 목록 (a)', () => {
  test('목록의 어절은 후보로 나오는 모든 표기에서 맨 앞에 오고, 2로 묶인 것은 밑줄이 없다', () => {
    assert.deepEqual(Object.keys(data.a), ['1', '2']);
    for (const [mask, list] of Object.entries(data.a)) {
      for (const word of list.split(' ')) {
        let found = 0;
        for (const [written, labial] of SPELLINGS) {
          const yale = convert(word, { labial: written });
          const at = parseYaleWordCandidates(yale, { labial }).findIndex((c) => c.hangul === word);
          assert.ok(at <= 0, `${yale}: ${word}가 ${at + 1}위`);
          if (at < 0) continue;
          found++;
          if (mask === '2') assert.equal(isUncertain(yale, { labial }), false, yale);
        }
        assert.ok(found > 0, word);
      }
    }
  });
});
