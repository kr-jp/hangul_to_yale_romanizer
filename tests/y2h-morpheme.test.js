// 형태소 표기(하이픈·괄호)와 경계 기호 처리 테스트 (2026-10-10 수정)
// - 하이픈·마침표가 든 어절도 후보를 낸다 (구간마다 확률 변환이므로 교정 가능해야 함)
// - 선두·말미 하이픈 보존(-ko → -고), 자음만의 형태소는 자모(-(u)n → -(으)ㄴ)
// - 매핑 없는 모음 토큰('wo')으로 인한 문자 소실 방지, 변환되지 않는 토큰의 대소문자 보존
// - keepHyphens 옵션: 어절 내부 '-'를 한글 출력에 남김 (mek-ess-ta → 먹-었-다)
// - 괄호 속 자음은 낱말에 붙은 괄호에서만 자모로 (-(u)n → -(으)ㄴ, (p. 12)는 그대로) (2026-12)
// - 숫자에 바로 붙은 한 글자는 번호로 보고 그대로 ((1a), (3a-c), 2001a), i는 변환 (3i → 3이) (2026-12)
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  reverseConvert, parseYaleWordCandidates, setFrequencyData,
} from '../src/converter/y2h.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const words = (w, opts) => parseYaleWordCandidates(w, opts).map((c) => c.hangul);

describe('인용형 하이픈 보존 (탐욕 폴백)', () => {
  test('어미·접사·어간의 하이픈', () => {
    assert.equal(reverseConvert('-ko'), '-고');
    assert.equal(reverseConvert('mek-'), '먹-');
    assert.equal(reverseConvert('-ess-'), '-었-');
    assert.equal(reverseConvert('-keyss-'), '-겠-');
  });

  test('단독 하이픈(대시)도 사라지지 않음', () => {
    assert.equal(reverseConvert('a - b'), '아 - b');
    assert.equal(reverseConvert('-'), '-');
  });

  test('어절 내부 하이픈은 기본적으로 제거 (현행 유지)', () => {
    assert.equal(reverseConvert('mek-ess-ta'), '먹었다');
    assert.equal(reverseConvert('ka-ss-ta'), '갔다');
    assert.equal(reverseConvert('Chelswu-ka hakkyo-ey ka-ss-ta.'), '철수가 학교에 갔다.');
  });
});

describe('자음만의 형태소 → 자모', () => {
  test('괄호 표기', () => {
    assert.equal(reverseConvert('-(u)n'), '-(으)ㄴ');
    assert.equal(reverseConvert('-(u)l kes'), '-(으)ㄹ 것');
    assert.equal(reverseConvert('-(s)supnita'), '-(ㅅ)습니다');
    assert.equal(reverseConvert('-(e/a)se'), '-(어/아)서');
    assert.equal(reverseConvert('-(u)si-'), '-(으)시-');
  });

  test('하이픈 사이의 자음', () => {
    assert.equal(reverseConvert('-n-'), '-ㄴ-');
    assert.equal(reverseConvert('-ss-'), '-ㅆ-');
  });

  test('형태소 맥락이 아니면 원문 그대로 (약어·단위·쪽수)', () => {
    assert.equal(reverseConvert('pp. 23-45'), 'pp. 23-45');
    assert.equal(reverseConvert('(214m)'), '(214m)');
    assert.equal(reverseConvert('NP-ka'), 'NP-가');
  });
});

describe('괄호 속 자음 — 낱말에 붙은 괄호만 형태소 표기로 본다', () => {
  // 왼쪽 = 입력, 오른쪽 = 출력. 앞의 셋은 실제 논문에서 뽑은 표기, 나머지는 같은 부류의 표기
  const MORPHEMES = {
    '-(k)wa': '-(ㄱ)와',
    '-(l)ul': '-(ㄹ)을',
    '–(s)ase': '–(ㅅ)아서',
    '(n)un': '(ㄴ)은',
    '(u)n/(n)un': '(으)ㄴ/(ㄴ)은',
    'ka(n)': '가(ㄴ)',
    'ka(n)ta': '가(ㄴ)다',
    'kap(s)-i': '갑(ㅅ)-이',
    '(k)-ey': '(ㄱ)-에',
    'n(un)': 'ㄴ(은)',
    '-((u)n)': '-((으)ㄴ)',
    '(-(u)n.)': '(-(으)ㄴ.)',
    '-(n/l)un': '-(ㄴ/ㄹ)은',
    'ka-*(n)': '가-*(ㄴ)',
    'ka(*n)ta': '가(*ㄴ)다',
  };
  const AS_IS = {
    '쪽수·주석·서지 약어': ['(p. 12)', '(pp. 1–3)', '(p.12)', '(n. 5)', '(ch. 2)', '(c. 1450)', '(cf. p. 3)', '(p.c.)', '(n.d.)'],
    '통계·함수': ['(p < .05)', '(p<.05)', '(n = 120)', 't(24) = 2.1', '(t(24) = 2.1, p < .05)', 'p(x)', 'p(w|c)'],
    '예문 번호·음소 나열': ['(c)', '(c),', '(14c)', '(p, t, k)', '(k/n)', '(n)', 'k(ㄱ)', 'ㄱ(k)'],
    '영어 낱말의 복수형': ['subject(s)', 'Author(s),', '"word(s)"'],
  };

  test('낱말에 붙은 괄호의 자음은 자모', () => {
    for (const [yale, hangul] of Object.entries(MORPHEMES)) assert.equal(reverseConvert(yale), hangul, yale);
  });

  for (const [name, list] of Object.entries(AS_IS)) {
    test(`${name}: 원문 그대로`, () => {
      for (const keepHyphens of [false, true]) {
        for (const text of list) assert.equal(reverseConvert(text, { keepHyphens }), text);
      }
    });
  }

  test('앞에 붙은 낱말이 Yale이어도 괄호 안에 마침표·띄어쓰기가 있으면 약어', () => {
    assert.equal(reverseConvert('Kim(n.d.)'), '김(n.d.)');
    assert.equal(reverseConvert('Kim(p. 12)'), '김(p. 12)');
  });

  test('닫히지 않은 괄호는 형태소 표기가 아니다', () => {
    assert.equal(reverseConvert('ka(n'), '가(n');
    assert.equal(reverseConvert('n)un'), 'n)은');
  });

  test('받침 자음으로 시작하는 어미는 떨어진 괄호에서도 자모 (현행 유지)', () => {
    assert.equal(reverseConvert('(nta)'), '(ㄴ다)');
    assert.equal(reverseConvert('(lkka)'), '(ㄹ까)');
  });

  test('화면처럼 공백으로 나눈 토큰별로 변환해도 같다', () => {
    for (const text of [...Object.keys(MORPHEMES), ...Object.values(AS_IS).flat()]) {
      assert.equal(text.replace(/\S+/g, (token) => words(token)[0]), reverseConvert(text), text);
    }
  });
});

describe('번호의 글자 — 숫자에 바로 붙은 한 글자는 그대로 둔다', () => {
  const LABELS = {
    // 실제 논문에서 뽑은 표기
    '논문의 예문 번호·연도': [
      '1a', '1a.', '1a:', '1a;', '1a)', '(1a)', '(1a))', '(1e),', '(68a),', '(7a–d)', '(25a–f)', '(14a, c)',
      '(2017a,', '(2010a).', 'Park2017a,', '(1a/Korean,',
    ],
    '같은 부류의 번호': ["(2a')", '(5)a', '(5)a,b', '1A', 'H1a', '（1a）', '（5）a', '（１a）', '10a.m.'],
    '범위와 나열': [
      '(3a-c)', '(3b-c)', '(3c-e)', '(7a–e)', '(4a,b)', '(4b,e)', '(4a/b)', '(4a、e)', '(4b，e)', '(4a～e)', '(4a・b)',
      '(7a\u2212e)',
      '(4a)-(4c)', '(12a-c,e)', '2001a,b', '1999a/2001e',
    ],
  };
  const KOREAN = {
    '3i': '3이',
    '(3)i': '(3)이',
    '3i-ta': '3이다',
    '3m-i': '3m-이',
    '2ey': '2에',
    '1uy': '1의',
    '10sal': '10살',
    '1992nyen': '1992년',
    '2-a': '2-아',
    'ilk]1-e': '읽]1-어',
    // 숫자 뒤가 한 글자로 끝나지 않으면 낱말이다 (음절 구분 기호를 넣은 '3어절', '3아이')
    '3ecel': '3어절',
    '3e.cel': '3어절',
    '3e-cel': '3어절',
    '3a.i': '3아이',
  };

  for (const [name, list] of Object.entries(LABELS)) {
    test(`${name}: 원문 그대로`, () => {
      for (const keepHyphens of [false, true]) {
        for (const text of list) assert.equal(reverseConvert(text, { keepHyphens }), text);
      }
    });
  }

  test('번호가 든 줄에서 나머지는 변환한다', () => {
    assert.equal(reverseConvert('Kim 2001a, b'), '김 2001a, b');
    assert.equal(reverseConvert('(1a) Mina-ka cip-ey ka-ss-ta'), '(1a) 미나가 집에 갔다');
  });

  test('숫자 뒤의 한국어는 변환한다', () => {
    for (const [yale, hangul] of Object.entries(KOREAN)) assert.equal(reverseConvert(yale), hangul, yale);
  });

  test('화면처럼 공백으로 나눈 토큰별로 변환해도 같다', () => {
    for (const text of [...Object.values(LABELS).flat(), ...Object.keys(KOREAN)]) {
      assert.equal(text.replace(/\S+/g, (token) => words(token)[0]), reverseConvert(text), text);
    }
  });
});

describe('labels 옵션 — 줄머리의 번호로 본 토큰은 그대로 둔다 (lib/example-labels.ts)', () => {
  const labels = new Set(['a.', '(i)', "a'.", 'A:', 'a．', 'e)', "(a')", '[i]', '（e）']);
  const first = (token, opts) => parseYaleWordCandidates(token, opts)[0].hangul;

  test('목록에 있는 토큰만, 목록이 있을 때만', () => {
    for (const keepHyphens of [false, true]) {
      for (const token of labels) assert.equal(first(token, { labels, keepHyphens }), token);
      assert.equal(first('(a)', { labels, keepHyphens }), '(아)');
      assert.equal(first('i.', { labels, keepHyphens }), '이.');
    }
    // 앞의 결과가 다음 변환에 남지 않는다
    for (const [token, hangul] of [['a.', '아.'], ['(i)', '(이)'], ["a'.", "아'."], ['A:', '아:']]) {
      assert.equal(first(token), hangul);
      assert.equal(first(token, { labels }), token);
      assert.equal(first(token, { labels: null }), hangul);
    }
  });

  test('번호 뒤에 구두점이나 본문이 이어져도 번호는 그대로, 낱말에 붙은 괄호는 변환', () => {
    for (const [token, hangul] of [['a．Mina-ka', 'a．미나가'], ['A:eti', 'A:어디'], ['a.*ka-ss-ta', 'a.*갔다'], ['（e）ka', '（e）가']]) {
      assert.equal(first(token, { labels }), hangul);
    }
    for (const token of ['(i),', '(i).', '((i)', '(i)/(i),', '“(i)”', 'e),', "(a'),", '[i];', '（e）、', 'a.,']) {
      assert.equal(first(token, { labels }), token);
    }
    for (const [token, hangul] of [
      ['-(i)na', '-(이)나'], ['(i)na', '(이)나'], ['chayk(i)', '책(이)'], ['(i)-lang', '(이)-랑'], ['ke)', '거)'], ['a...', '아...'], ['a.i', '아이'],
    ]) {
      assert.equal(first(token, { labels }), first(token));
      assert.equal(first(token, { labels }), hangul);
    }
  });

  test('사용자 사전이 먼저', () => {
    const dict = { segment: new Map(), whole: new Map([['a', '아']]) };
    assert.equal(first('a.', { labels, dict }), '아.');
    assert.equal(first('(i)', { labels, dict }), '(i)');
  });
});

describe('문자 소실 방지·원문 보존', () => {
  test("'wo'(Yale에 없는 모음 표기)가 있어도 자음이 사라지지 않음", () => {
    assert.equal(reverseConvert('kwon'), 'kw온');
    assert.equal(reverseConvert('won'), 'w온');
    assert.equal(reverseConvert('two'), 'tw오');
  });

  test('변환되지 않는 토큰은 대소문자 유지', () => {
    assert.equal(reverseConvert('NP'), 'NP');
    assert.equal(reverseConvert('PST'), 'PST');
  });

  test('숫자 사이·말줄임표의 기호 보존', () => {
    assert.equal(reverseConvert('1992-92nyen'), '1992-92년');
    assert.equal(reverseConvert('e...e...kuliko'), '어...어...그리고');
  });
});

describe('keepHyphens 옵션', () => {
  const keep = { keepHyphens: true };

  test('형태소 경계를 남김', () => {
    assert.equal(reverseConvert('mek-ess-ta', keep), '먹-었-다');
    assert.equal(reverseConvert('Chelswu-ka hakkyo-ey', keep), '철수-가 학교-에');
  });

  test('자음만의 형태소는 종성에 붙이지 않고 자모로', () => {
    assert.equal(reverseConvert('ka-ss-ta', keep), '가-ㅆ-다');
    assert.equal(reverseConvert('ka-n-ta', keep), '가-ㄴ-다');
  });

  test("음절 경계 '.'은 옵션과 무관하게 제거", () => {
    assert.equal(reverseConvert('ce.nel-ul', keep), '저널-을');
  });

  test('후보 경로도 같은 결과', () => {
    assert.equal(words('mek-ess-ta', keep)[0], '먹-었-다');
  });
});

describe('하이픈·마침표가 든 어절의 후보 (빈도 데이터 주입)', () => {
  before(() => {
    const data = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'syllable-freq.json'), 'utf8'));
    setFrequencyData({ syllable: data.u, bigram: data.b, word: data.w, piece: data.h, whole: data.a });
  });
  after(() => setFrequencyData({}));

  test('형태소 경계가 있어도 후보를 고를 수 있음', () => {
    assert.ok(words('cenel-ul').includes('저널을'));
    assert.ok(words('tulama-lul').includes('드라마를'));
  });

  test('1위는 구간별 최선의 연결 (통째 변환과 일치)', () => {
    for (const w of ['cenel-ul', 'tulama-lul', 'salam-tul-i', 'Chelswu-ka']) {
      assert.equal(words(w)[0], reverseConvert(w));
    }
  });

  test('음절을 모두 구분해도 양순음 모호성은 후보로 남음', () => {
    assert.deepEqual(words('pu.lo.ku.laym'), ['부로그램', '브로그램']);
  });

  test('인용형 하이픈은 후보에도 유지', () => {
    assert.ok(words('-ko').every((w) => w.startsWith('-')));
  });
});
