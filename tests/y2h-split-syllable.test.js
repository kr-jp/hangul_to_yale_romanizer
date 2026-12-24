// 하이픈이 음절 가운데 놓인 표기 (2026-12)
// 형태소 경계는 음절 가운데 오기도 한다: ha-yss-ta(했다), pw-ass-ta(봤다), toy-c-yo(되죠). 하이픈을 빼면 표준 표기와 같다.
// - 반모음 | 모음, 모음 | y, ㅅ·ㅈ·ㅊ | 여…·요의 경계는 이어 읽는다. '-'를 남기는 설정에서도 한글로 나눌 수 없는 자리에는 '-'가 없다
// - 표준 표기에서 음절과 맞는 경계, 영어 이름과 변항은 그대로
// - 사용자 사전과 후보 창도 같은 구간을 쓴다
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { analyzeToken, isUncertain, parseYaleWordCandidates, reverseConvert, setFrequencyData } from '../src/converter/y2h.js';
import { EMPTY_DICT, applyChange, describeToken, entriesUsedIn, planCorrection } from '../src/lib/user-dict.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const opts = (extra = {}) => ({ sep: '', labial: true, keepHyphens: false, dict: null, ...extra });
const read = (word, extra) => parseYaleWordCandidates(word, opts(extra))[0].hangul;

before(() => {
  const data = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'syllable-freq.json'), 'utf8'));
  setFrequencyData({ syllable: data.u, bigram: data.b, word: data.w, piece: data.h });
});
after(() => setFrequencyData({}));

// [표기, 읽기, '-'를 남길 때]. 앞의 여섯 줄은 실제 논문에서 뽑은 표기, 나머지는 같은 부류의 표기
const JOINED = {
  '반모음 | 모음': [
    ['pw-ass-ta', '봤다', '봤-다'], ['w-ass-e', '왔어', '왔-어'], ['cw-eyo', '줘요', '줘요'], ['tw-ayyo', '돼요', '돼요'],
    ['masy-ess-ci', '마셨지', '마셨-지'], ['ha-sy-ess-eyo', '하셨어요', '하-셨-어요'], ['kacyew-ass-e', '가져왔어', '가져왔-어'],
    ['ke-y-eyyo', '거예요', '거-예요'],
    ['kow-un', '고운', '고운'], ['alumtaw-ess-ta', '아름다웠다', '아름다웠-다'], ['po-y-ess-ta', '보였다', '보-였-다'],
    ['cwuk-y-e', '죽여', '죽-여'], ['pw-a-ss-ta', '봤다', '봐-ㅆ-다'], ['W-ass-ta', '왔다', '왔-다'],
  ],
  '모음 | y': [
    ['ha-yss-ta', '했다', '했-다'], ['mos-ha-yss-ta', '못했다', '못-했-다'], ['ha-yss-ci-yo', '했지요', '했-지-요'],
    ['kula-y', '그래', '그래'], ['ke-y', '게', '게'], ['ha-yya', '해야', '해야'], ['ca-ss-ta-yyo', '잤대요', '자-ㅆ-대요'],
    ['ha-y-ss-ta', '했다', '해-ㅆ-다'], ['ha.yss.ta', '했다', '했다'], ['ha-yssta', '했다', '했다'],
    ['ha-nta-yyo', '한대요', '하-ㄴ대요'], ['-nta-yyo', '-ㄴ대요', '-ㄴ대요'],
  ],
  'ㅅ·ㅈ·ㅊ | 여…·요': [
    ['kec-yo', '거죠', '거죠'], ['toy-c-yo', '되죠', '되-ㅈ-요'], ['salam-i-c-yo', '사람이죠', '사람-이-ㅈ-요'],
    ['po-s-yess-nuntey', '보셨는데', '보-ㅅ-였-는데'],
    ['kac-yess-ta', '가졌다', '가졌-다'], ['mas-yess-ta', '마셨다', '마셨-다'], ['koch-yess-ta', '고쳤다', '고쳤-다'],
    ['tenc-ye', '던져', '던져'], ['mas-y-ess-ta', '마셨다', '마셨-다'], ['c-yess-ta', '졌다', 'ㅈ-였-다'], ['-c-yo', '-죠', '-ㅈ-요'],
  ],
};

// 이으면 안 되는 표기: 음절과 맞는 경계, 영어 이름·변항·약어
const KEPT = {
  '음절과 맞는 경계': [
    ['hay-ss-ta', '했다', '해-ㅆ-다'], ['hay-ess-ta', '해었다', '해-었-다'], ['ha-yess-ta', '하였다', '하-였-다'],
    ['toy-ess-ta', '되었다', '되-었-다'], ['kay-eykey', '개에게', '개-에게'], ['ka-ye', '가여', '가-여'], ['ke-ya', '거야', '거-야'],
    ['mek-ye', '먹여', '먹-여'], ['puth-ye', '붙여', '붙-여'], ['po-ass-ta', '보았다', '보-았-다'],
    ['nuc-yelum', '늦여름', '늦-여름'], ['ches-yelum', '첫여름', '첫-여름'], ['ches-yeseng', '첫여성', '첫-여성'],
    ['kes-yo', '것요', '것-요'], ['kkoch-yo', '꽃요', '꽃-요'], ['kec.yo', '겆요', '겆요'],
  ],
  '영어 이름·변항·약어': [
    ['Sally-eykey', '살ly에게', '살ly-에게'], ['Matthew-eykey', '맏터w에게', '맏터w-에게'], ['Mary-eykey', 'Mary-에게', 'Mary-에게'],
    ['Y-ey', 'Y-에', 'Y-에'], ['W-i-ta', 'W-이다', 'W-이-다'], ['y-ka', 'y-가', 'y-가'], ['sky-un', 'sky-은', 'sky-은'],
    ['IP-y', 'IP-y', 'IP-y'], ['HA-YSS-TA', 'HA-YSS-TA', 'HA-YSS-TA'], ['Kim, C.-Y.', '김, C.-Y.', '김, C.-Y.'],
  ],
};

for (const [title, groups] of [['이어 읽는 경계', JOINED], ['그대로 두는 경계', KEPT]]) {
  describe(title, () => {
    for (const [name, list] of Object.entries(groups)) {
      test(name, () => {
        for (const [yale, hangul, kept] of list) {
          assert.equal(reverseConvert(yale), hangul, yale);
          assert.equal(reverseConvert(yale, { keepHyphens: true }), kept, `${yale} ('-'를 남김)`);
        }
      });
    }
  });
}

describe('후보와 사용자 사전', () => {
  test('음절과 맞는 자리로 하이픈을 옮긴 표준 표기와 후보·밑줄이 같다', () => {
    for (const [split, standard] of [['ha-yss-ta', 'hayss-ta'], ['pw-ass-ta', 'pwass-ta'], ['mwunecy-ess-ta', 'mwunecyess-ta']]) {
      assert.deepEqual(parseYaleWordCandidates(split, opts()), parseYaleWordCandidates(standard, opts()), split);
      assert.equal(isUncertain(split, opts()), isUncertain(standard, opts()), split);
    }
  });

  test('이으면 하이픈이 남지 않는 단어는 하이픈 없는 표기와 후보가 같다. 순위는 하이픈 쪽이 나을 수 있다 (무너져 / 문어져)', () => {
    const readings = (word) => parseYaleWordCandidates(word, opts()).map((c) => c.hangul);
    for (const [split, standard] of [['mwunec-ye', 'mwunecye'], ['cikyew-un', 'cikyewun'], ['tuly-e', 'tulye']]) {
      assert.deepEqual(readings(split).sort(), readings(standard).sort(), split);
    }
    assert.equal(readings('mwunec-ye')[0], '무너져');
    assert.equal(readings('mwunecye')[0], '문어져');
  });

  test('문장부호와 괄호가 붙은 토큰', () => {
    for (const [token, hangul] of [['ha-yss-ta.', '했다.'], ['‘pw-ass-e?’', '‘봤어?’'], ['[ha-se-yyo', '[하세요'], ['mi:chy-ess-nya', '미:쳤냐']]) {
      assert.equal(read(token), hangul);
    }
  });

  test('구간은 이은 뒤의 것 — 입력 칸도 그 구간대로 나뉜다', () => {
    assert.deepEqual(analyzeToken('ha-yss-ta.').segments, ['hayss', 'ta']);
    assert.deepEqual(analyzeToken('toy-c-yo').segments, ['toy', 'c', 'yo']);
    assert.equal(describeToken('ha-yss-ta', opts()).prefill, '했-다');
    assert.equal(describeToken('toy-c-yo', opts()).prefill, '되-ㅈ-요');
    assert.equal(planCorrection('ha-yss-ta', '했다', opts()).kind, 'none');
    assert.equal(planCorrection('toy-c-yo', '되죠', opts()).kind, 'none');
  });

  test('고친 결과를 기억하고, 하이픈을 달리 넣은 표기에도 쓴다', () => {
    const plan = planCorrection('tuly-e', '드려', opts());
    assert.deepEqual(plan.segment.add, [{ scope: 'segment', key: 'tulye', value: '드려' }]);
    const dict = applyChange(EMPTY_DICT, plan.segment);
    assert.equal(read('tuly-e', { dict }), '드려');
    assert.equal(read('tulye', { dict }), '드려');
    assert.deepEqual(entriesUsedIn('tuly-e', dict), dict);
  });

  test('원문의 하이픈대로 나눈 사전 값 — 이어 읽기 전에 저장한 항목도 그대로 쓰인다', () => {
    const dict = { segment: new Map(), whole: new Map([['ha-yss-ta', '하-였-다'], ['pw-ass-ta', '봤다']]) };
    assert.equal(read('ha-yss-ta', { dict }), '하였다');
    assert.equal(read('ha-yss-ta', { dict, keepHyphens: true }), '하-였-다');
    assert.equal(read('pw-ass-ta', { dict }), '봤다');
    assert.deepEqual(planCorrection('ha-yss-ta', '하-였-다', opts()).whole.add, [{ scope: 'whole', key: 'ha-yss-ta', value: '하-였-다' }]);
  });

  test("초성으로 넘어가는 ㅈ 뒤의 '요'를 사전에서 바꾼 경우", () => {
    assert.equal(read('toy-c-yo', { dict: { segment: new Map([['yo', '유']]), whole: new Map() } }), '되쥬');
    assert.equal(read('toy-c-yo', { dict: { segment: new Map([['yo', '뇨']]), whole: new Map() } }), '되ㅈ뇨');
    // 끝이 빈 값(직접 입력한 '되-ㅈ-')에서도 변환이 멈추지 않는다
    assert.equal(read('toy-c-yo', { dict: { segment: new Map(), whole: new Map([['toy-c-yo', '되-ㅈ-']]) } }), '되ㅈ');
  });

  test('번호의 범위는 잇지 않는다', () => {
    for (const [token, inner] of [['(3a-y)', 'a-y'], ['(3w-a)', 'w-a']]) {
      assert.equal(read(token), token);
      assert.equal(describeToken(token, opts()).prefill, inner);
    }
  });
});
