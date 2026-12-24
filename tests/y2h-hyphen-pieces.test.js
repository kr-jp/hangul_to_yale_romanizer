// 하이픈으로 나뉜 조각의 읽기 (빈도 데이터의 h, src/converter/y2h.js preferListed) (2026-12)
// 음절과 단어의 빈도는 어절에서 센 것이라 혼자 쓰이지 않는 어간이 밀렸다: aphu-n → 앞은, nappu-n → 납분, mwunec-ye → 문어져.
// 형태소로 나누어 센 빈도에서 다른 읽기보다 훨씬 흔한 조각을, 뒤에 오는 것의 종류마다 목록으로 두고 맨 앞에 놓는다
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { convert } from '../src/converter/h2y.js';
import { isUncertain, parseYaleWordCandidates, PLACES, reverseConvert, setFrequencyData } from '../src/converter/y2h.js';

const data = JSON.parse(readFileSync(new URL('../data/syllable-freq.json', import.meta.url), 'utf8'));
const following = JSON.parse(readFileSync(new URL('../src/data/following.json', import.meta.url), 'utf8'));
const use = (piece) => setFrequencyData({ syllable: data.u, bigram: data.b, word: data.w, piece, whole: data.a });

before(() => use(data.h));
after(() => setFrequencyData({}));

const READINGS = {
  '홀로 쓰이지 않는 어간': [
    ['aphu-n', '아픈'], ['nappu-n', '나쁜'], ['ippu-ci', '이쁘지'], ['nuli-n', '느린'], ['ile-n', '이런'], ['ile-ha-n', '이러한'],
    ['makhi-myen', '막히면'], ['swumki-ko', '숨기고'], ['mosi-ko', '모시고'], ['tuli-n', '드린'], ['twutuleci-n', '두드러진'],
    ['salanam-ass-ta', '살아남았다'], ['mwunettuli-ko', '무너뜨리고'], ['manha-ci-ko', '많아지고'], ['manha-cye-ss-ta', '많아졌다'],
  ],
  "줄어든 '어'": [
    ['mwunec-ye', '무너져'], ['mwunecye-ss-ta', '무너졌다'],
  ],
  '하다·되다 앞의 명사': [
    ['cipwul-ha-n', '지불한'], ['maci-ha-nun', '맞이하는'], ['malyen-toy-n', '마련된'], ['cipwul-hay-ss-ta', '지불했다'],
  ],
  '같은 철자라도 뒤에 오는 것에 따라': [
    ['cwuki-ka', '주기가'], ['cwuki-lul', '주기를'], ['cwuki-ko', '죽이고'], ['cwuki-ess-ta', '죽이었다'],
    ['akki-ka', '악기가'], ['akki-ko', '아끼고'], ['noli-lul', '놀이를'], ['noli-ko', '노리고'],
    ['Mali-ka', '마리가'], ['Mali-nun', '마리는'], ['mali-ta', '말이다'],
  ],
};

for (const [title, list] of Object.entries(READINGS)) {
  test(title, () => {
    for (const [yale, hangul] of list) {
      assert.equal(reverseConvert(yale, { labial: true }), hangul, yale);
      assert.equal(reverseConvert(yale, { labial: false }), hangul, `${yale} (설정 끔)`);
      // 양순음 뒤의 ㅜ를 u로 쓴 표기
      const short = yale.replace(/([mp]h?)wu/g, '$1u');
      assert.equal(reverseConvert(short, { labial: true }), hangul, short);
    }
  });
}

test("어미 '어'를 어간에 붙여 나눈 표기도 읽는다 (cek-ess-ta를 ceke-ss-ta로)", () => {
  for (const [yale, hangul] of [
    ['ceke-ss-ta', '적었다'], ['cwuke-ss-ta', '죽었다'], ['capa-ss-ta', '잡았다'], ['pata-ss-ta', '받았다'], ['manha-ss-ta', '많았다'],
    ['neme-se', '넘어서'], ['cwuke-se', '죽어서'],
  ]) assert.equal(reverseConvert(yale), hangul, yale);
});

test("하이픈이 없거나 조각이 '.'에 닿은 표기는 목록의 영향을 받지 않는다", () => {
  const words = ['aphun', 'nappun', 'mwunecye', 'mali', 'cwuki', 'mali.nun', 'aphu.n', 'han.kwuk.e', 'cwuki.ko-to', 'ku.cwuki-ka'];
  const read = () => words.map((w) => [parseYaleWordCandidates(w), isUncertain(w)]);
  const withList = read();
  use(null);
  const without = read();
  use(data.h);
  assert.deepEqual(withList, without);
});

test("사용자 사전이 먼저이고, '-'를 남기는 설정에서도 읽기는 같다", () => {
  const dict = { segment: new Map([['cwuki', '주기']]), whole: new Map() };
  assert.equal(reverseConvert('cwuki-ko', { dict }), '주기고');
  assert.equal(reverseConvert('aphu-n nappu-n cwuki-ko', { keepHyphens: true }), '아프-ㄴ 나쁘-ㄴ 죽이-고');
});

test('목록에 없는 후보도 그대로 고를 수 있다', () => {
  const readings = (w) => parseYaleWordCandidates(w).map((c) => c.hangul);
  assert.deepEqual(readings('aphu-n').slice(0, 2), ['아픈', '앞은']);
  use(null);
  const before = readings('aphu-n');
  use(data.h);
  assert.deepEqual(readings('aphu-n').sort(), before.sort());
});

describe('빈도 데이터의 목록 (h)', () => {
  // 자리마다 그 자리가 되는 표기
  const WRITE = {
    other: (y) => `${y}-`, end: (y) => `-${y}`, coda: (y) => `${y}-n`, past: (y) => `${y}-ss-ta`, noun: (y) => `${y}-lul`,
    topic: (y) => `${y}-nun`, auxiliary: (y) => `${y}-cwu-ko`, jida: (y) => `${y}-ci-ko`, connective: (y) => `${y}-se`,
    ending: (y) => `${y}-ko`, derivation: (y) => `${y}-ha`,
  };

  test('목록의 조각은 후보로 나오는 모든 표기에서 맨 앞에 오고, 밑줄은 근거가 뚜렷할 때만 없다', () => {
    assert.deepEqual(Object.keys(WRITE), PLACES);
    for (const [mask, list] of Object.entries(data.h)) {
      const places = PLACES.map((name, i) => [name, mask & (1 << i), mask & (1 << (i + PLACES.length))]).filter(([, first, sure]) => first || sure);
      assert.ok(places.length > 0, mask);
      for (const piece of list.split(' ')) {
        for (const [place, , sure] of places) {
          let found = 0;
          for (const [written, labial] of [[true, true], [false, true], [false, false]]) {
            const word = WRITE[place](convert(piece, { labial: written }));
            const at = parseYaleWordCandidates(word, { labial }).findIndex((c) => c.parts[0] === piece);
            assert.ok(at <= 0, `${word}: ${piece}가 ${at + 1}위`);
            if (at < 0) continue;
            found++;
            if (sure) assert.equal(isUncertain(word, { labial }), false, word);
          }
          assert.ok(found > 0, `${piece} (${place})`);
        }
      }
    }
  });

  test('뒤따르는 말의 표에서 Yale 표기가 겹치지 않는다', () => {
    const seen = new Map();
    for (const [name, words] of Object.entries(following)) {
      for (const word of words.split(' ')) {
        assert.match(word, /^[가-힣]+-?$/);
        for (const yale of new Set([convert(word, { labial: true }), convert(word, { labial: false })])) {
          assert.ok(!seen.has(yale), `${yale}: ${word} (${name}), ${seen.get(yale)}`);
          seen.set(yale, word);
        }
      }
    }
  });
});
