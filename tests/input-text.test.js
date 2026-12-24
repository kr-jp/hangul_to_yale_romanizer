// 변환 전 입력 정리 (src/lib/input-text.ts) — PDF에서 복사한 하이픈류·반각 자모를 엔진이 아는 글자로
// 글자는 이름 대신 코드로 적는다 (눈으로는 '-'와 구별되지 않는다)
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeInput, splitLines } from '../src/lib/input-text.ts';
import { buildFormattedOutput, collectShareGlosses } from '../src/lib/convert-pipeline.ts';
import { dictFromJSON, dictToJSON, entriesUsedIn, isValidKey, normalizeKey } from '../src/lib/user-dict.ts';
import { setFrequencyData } from '../src/converter/y2h.js';

const y2h = (s) => normalizeInput(s, 'y2h');
const h2y = (s) => normalizeInput(s, 'h2y');

describe('하이픈류', () => {
  test('하이픈과 뜻이 같은 글자는 두 방향 모두 -', () => {
    for (const hyphen of ['\u2010', '\u2011', '\uFE63', '\uFF0D']) {
      assert.equal(y2h(`haksayng${hyphen}i`), 'haksayng-i');
      assert.equal(h2y(`학생${hyphen}이`), '학생-이');
    }
  });

  test('대시는 Yale 글자에 붙어 있을 때만 - (Yale→한글)', () => {
    for (const dash of ['\u2012', '\u2013', '\u2212', '\u00AD']) {
      assert.equal(y2h(`haksayng${dash}i`), 'haksayng-i');
      assert.equal(y2h(`${dash}ko mek${dash}`), '-ko mek-');
      assert.equal(y2h(`${dash}(u)n`), '-(u)n');
    }
    assert.equal(y2h('1\u20133, 5 \u2013 7'), '1\u20133, 5 \u2013 7');
    assert.equal(y2h('mek-ta \u2013 ka-ta'), 'mek-ta \u2013 ka-ta');
    assert.equal(y2h('mek-ta\u2014ka-ta'), 'mek-ta\u2014ka-ta'); // 줄표는 문장부호
  });

  test('번호 범위의 대시는 그대로, 단위 뒤의 대시는 형태소 경계 (Yale→한글)', () => {
    for (const dash of ['\u2012', '\u2013', '\u2212']) {
      for (const range of ['(7a#d)', '2001a#c', '(5)a#c', '(3b#e),', '7A#D']) {
        const text = range.replace('#', dash);
        assert.equal(y2h(text), text);
      }
      for (const word of ['214m#nun', '5kg#i', '3m#i', '1992nyen#ey', 'ku]1#n', 'e1#ka']) {
        assert.equal(y2h(word.replace('#', dash)), word.replace('#', '-'));
      }
    }
    assert.equal(y2h('7a\u00ADd'), '7a-d'); // 줄 끝에서 나뉜 자리의 소프트 하이픈
  });

  test('한글→Yale에서는 원문의 대시를 그대로 둔다', () => {
    assert.equal(h2y('SOV\u2013SVO 어순, 1\u20133쪽'), 'SOV\u2013SVO 어순, 1\u20133쪽');
  });

  test('보이지 않는 소프트 하이픈은 지운다', () => {
    assert.equal(h2y('학\u00AD생'), '학생');
    assert.equal(y2h('1\u00AD2'), '12');
  });
});

describe('낱자모', () => {
  test('반각 자모 51자는 모두 같은 자모의 호환 자모로', () => {
    let count = 0;
    for (let code = 0xffa1; code <= 0xffdc; code++) {
      const half = String.fromCharCode(code);
      if (!/\p{L}/u.test(half)) continue; // 배정되지 않은 코드
      count++;
      const full = h2y(half);
      assert.match(full, /^[\u3131-\u3163]$/, `U+${code.toString(16)}`);
      assert.equal(full.normalize('NFKC'), half.normalize('NFKC'), `U+${code.toString(16)}`);
    }
    assert.equal(count, 51);
  });

  test('홀로 있는 조합용 자모는 호환 자모로 (세종 말뭉치의 ᆫ다 등)', () => {
    assert.equal(h2y('가-\u11AB다'), '가-ㄴ다');
    assert.equal(h2y('\u1107'), 'ㅂ');
    assert.equal(h2y('\u1161'), 'ㅏ');
    assert.equal(h2y('\u11BB'), 'ㅆ');
  });

  test('완성형으로 합칠 수 있는 자모는 합치고, 옛한글 음절은 건드리지 않는다', () => {
    assert.equal(h2y('한국'.normalize('NFD')), '한국');
    const old = '\u1112\u119E\u11AB'; // ᄒᆞᆫ
    assert.equal(h2y(old), old);
  });
});

test('두 번 정리해도 같다', () => {
  for (const s of ['haksayng\u2011i \u2013ko 1\u20133', '학생\u2011이\u2011\uFFB2니다', '\u1112\u119E\u11AB ᆫ다', '\u00AD\u2010a']) {
    for (const f of [y2h, h2y]) assert.equal(f(f(s)), f(s));
  }
});

describe('PDF에서 복사한 예문의 변환', () => {
  before(() => {
    const d = JSON.parse(readFileSync(new URL('../data/syllable-freq.json', import.meta.url), 'utf8'));
    setFrequencyData({ syllable: d.u, bigram: d.b, word: d.w, piece: d.h, whole: d.a });
  });
  after(() => setFrequencyData());

  const convert = (text, direction, format = 'plain', keepHyphens = false) =>
    buildFormattedOutput(text, { sep: '', labial: true, keepHyphens, dict: null }, format, false, direction, new Map(), {
      enabled: false,
      map: new Map(),
    });

  test('Yale→한글 — 줄바꿈 없는 하이픈이 형태소 경계로 쓰인다', () => {
    assert.equal(convert('ce\u2011nun haksayng\u2011i\u2011pnita.', 'y2h'), '저는 학생입니다.');
    assert.equal(convert('Chelswu\u2013ka chayk\u2212ul ilk\u2010ess\u2010ta', 'y2h', 'plain', true), '철수-가 책-을 읽-었-다');
  });

  test('한글→Yale — 반각 자모와 하이픈이 Yale로', () => {
    assert.equal(convert('저\u2011는 학생\u2011이\u2011\uFFB2니다.', 'h2y'), 'ce-nun haksayng-i-pnita.');
  });

  test('LaTeX 출력의 원문 줄에도 -로 들어간다 (pdfLaTeX는 U+2011을 처리하지 못한다)', () => {
    assert.match(convert('haksayng\u2011i', 'y2h', 'latex'), /\\gll haksayng-i \\\\/);
  });
});

test('정리한 줄 텍스트가 글로스의 키와 같다', () => {
  const lines = splitLines('  haksayng\u2011i  wassta \n\n\u2013ko', 'y2h');
  assert.deepEqual(lines, ['haksayng-i  wassta', '-ko']);
  assert.deepEqual(collectShareGlosses(lines, new Map([['-ko', ['CONN']]])), { '-ko': ['CONN'] });
});

test('사용자 사전 — 정리한 입력으로 쓰인 항목을 찾고, 키도 같은 규칙으로 읽는다', () => {
  const dict = dictFromJSON({ segment: { mali: '마리' }, whole: { 'ki-ka': '키-가' } });
  assert.deepEqual(dictToJSON(entriesUsedIn('Mali\u2011nun ki\u2013ka', dict)), dictToJSON(dict));
  assert.equal(normalizeKey(' Ki\u2011ka '), 'ki-ka');
  assert.ok(isValidKey('whole', normalizeKey('ki\u2013ka')));
});
