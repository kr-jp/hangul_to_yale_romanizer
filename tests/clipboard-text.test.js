// 복사할 텍스트 (src/lib/clipboard.ts toClipboardText·exampleClipboardText, convert-pipeline.ts buildGlossTable) (2026-12-12)
// - Plain + タブ区切り ON: 공백 run → 탭, 개행 보존. 다른 형식·OFF면 그대로 (복사 버튼·예문 행 복사·출력 선택 자동복사 공통 —
//   예전에는 같은 치환식이 세 곳에 복제되어 있었다)
// - 글로스 3행 블록은 표(TSV)로 직접 만든다. 공백을 탭으로 바꾸면 번호를 켰을 때·가운데 칸이 빈 글로스·공백이 든 글로스에서
//   행마다 칸 수가 달라져 Word 표·Excel에 붙이면 열이 어긋났다
// - 글로스가 없으면 예전과 바이트 동일. 다만 예문 행 복사의 번호는 첫 행에 붙고 나머지 행은 첫 칸을 비운다
//   (2026-12-23. 예전에는 둘째 행에만 붙어 원문과 로마자의 열이 한 칸씩 어긋났다)
// - 번역 줄은 단어마다 탭으로 나누지 않는다 — 전체·예문 행·일부 선택 모두 (2026-12-23)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { exampleClipboardText, tabbedSelection, toClipboardText, usesTabs } from '../src/lib/clipboard.ts';
import { buildFormattedOutput, buildGlossTable, usesNumbers } from '../src/lib/convert-pipeline.ts';
import { quoteTranslation } from '../src/lib/gloss-format.js';

const OPTS = { sep: '', labial: true, keepHyphens: false };
const NO_OVERRIDES = new Map();
const LINE = '철수가 밥을 먹었다';
const TOKENS = ['철수가', '밥을', '먹었다'];
const ROMAS = ['chelswuka', 'papul', 'mekessta'];
// 예전의 치환식 그대로 (글로스 없는 경로가 바뀌지 않았는지 비교용)
const legacy = (text) => text.replace(/[^\S\r\n]+/g, '\t');
const columns = (text) => text.split('\n').map((row) => row.split('\t').length);

// 복사 버튼 (App.tsx handleCopy와 같은 조합)
function mainCopy(text, glossMap, { numbered = false, tabCopy = true, enabled = true, translations } = {}) {
  const gloss = { enabled, map: glossMap, translations };
  const output = buildFormattedOutput(text, OPTS, 'plain', numbered, 'h2y', NO_OVERRIDES, gloss);
  return toClipboardText(output, 'plain', tabCopy, () =>
    buildGlossTable(text, OPTS, numbered, 'h2y', NO_OVERRIDES, gloss),
  );
}
const rowCopy = (gloss, { numbered = false, tabCopy = true, format = 'plain', translation } = {}) =>
  exampleClipboardText(TOKENS, ROMAS, gloss, format, { numbered, exampleIndex: 2, tabCopy, translation });

describe('toClipboardText', () => {
  test('개행은 그대로, 공백 run(탭 포함)은 탭 하나', () => {
    assert.equal(toClipboardText('가 나  다\n라 \t마\n\n바', 'plain', true), '가\t나\t다\n라\t마\n\n바');
  });

  test('Plain 밖의 형식, タブ区切り OFF면 그대로', () => {
    for (const f of ['latex', 'markdown', 'gloss']) assert.equal(toClipboardText('가 나', f, true), '가 나');
    assert.equal(toClipboardText('가 나', 'plain', false), '가 나');
  });

  test('표가 있으면 표, 없으면(null) 공백 치환 — 표는 Plain + タブ区切り일 때만 만든다', () => {
    assert.equal(toClipboardText('가 나', 'plain', true, () => 'TABLE'), 'TABLE');
    assert.equal(toClipboardText('가 나', 'plain', true, () => null), '가\t나');
    let calls = 0;
    const table = () => {
      calls++;
      return 'TABLE';
    };
    assert.equal(toClipboardText('가 나', 'latex', true, table), '가 나');
    assert.equal(toClipboardText('가 나', 'plain', false, table), '가 나');
    assert.equal(calls, 0);
  });
});

describe('글로스 3행 블록 — 모든 행의 칸 수가 같다 (Plain + タブ区切り)', () => {
  const cases = [
    ['번호 켬', ['Cheolsu-NOM', 'rice-ACC', 'eat-PST'], true],
    ['가운데 칸이 빈 글로스', ['Cheolsu-NOM', '', 'eat-PST'], false],
    ['공백이 든 글로스', ['Cheolsu-NOM', 'rice ACC', 'eat-PST'], false],
    ['번호 + 빈 칸 + 공백', ['Cheolsu NOM', '', 'eat-PST'], true],
  ];
  for (const [name, cells, numbered] of cases) {
    const width = numbered ? 4 : 3;
    test(`복사 버튼 — ${name}`, () => {
      const text = mainCopy(LINE, new Map([[LINE, cells]]), { numbered });
      assert.deepEqual(columns(text), [width, width, width]);
      const rows = text.split('\n').map((r) => r.split('\t').slice(numbered ? 1 : 0));
      assert.deepEqual(rows, [TOKENS, ROMAS, cells]);
      if (numbered) assert.match(text, /^\(1\)\t/);
    });
    test(`예문 행 복사 — ${name}`, () => {
      const text = rowCopy(cells, { numbered });
      assert.deepEqual(columns(text), [width, width, width]);
      if (numbered) assert.match(text, /^\(3\)\t/); // 번호는 첫 행 (글로스 3행 블록의 Plain 출력과 같은 자리)
    });
  }

  test('여러 예문 — 글로스가 없는 예문은 2행, 블록 사이 빈 줄, 번호는 블록 첫 행', () => {
    const text = '철수가 밥을 먹었다\n영희가 왔다';
    const glosses = new Map([['철수가 밥을 먹었다', ['Cheolsu-NOM', '', 'eat-PST']]]);
    assert.equal(
      mainCopy(text, glosses, { numbered: true }),
      '(1)\t철수가\t밥을\t먹었다\n\tchelswuka\tpapul\tmekessta\n\tCheolsu-NOM\t\teat-PST\n\n' +
        '(2)\t영희가\t왔다\n\tyenghuyka\twassta',
    );
  });
});

describe('글로스가 없으면 예전과 같다', () => {
  test('복사 버튼 — 글로스 없음·글로스 편집 끔·내용 없는 글로스', () => {
    const output = buildFormattedOutput(LINE, OPTS, 'plain', true, 'h2y', NO_OVERRIDES, { enabled: false, map: new Map() });
    assert.equal(mainCopy(LINE, new Map(), { numbered: true }), legacy(output));
    assert.equal(mainCopy(LINE, new Map([[LINE, ['a', 'b', 'c']]]), { numbered: true, enabled: false }), legacy(output));
    assert.equal(mainCopy(LINE, new Map([[LINE, ['', ' ', '']]]), { numbered: true }), legacy(output));
  });

  test('예문 행 복사 — 번호 없음', () => {
    for (const gloss of [undefined, ['', '', '']]) {
      assert.equal(rowCopy(gloss), '철수가\t밥을\t먹었다\nchelswuka\tpapul\tmekessta');
      assert.equal(rowCopy(gloss, { tabCopy: false }), '철수가 밥을 먹었다\nchelswuka papul mekessta');
    }
  });

  test('한 낱말 글로스를 모두 채우고 번호 없음 — 표와 공백 치환 결과가 같다', () => {
    const cells = ['Cheolsu-NOM', 'rice-ACC', 'eat-PST'];
    const glossed = buildFormattedOutput(LINE, OPTS, 'plain', false, 'h2y', NO_OVERRIDES, {
      enabled: true,
      map: new Map([[LINE, cells]]),
    });
    assert.equal(mainCopy(LINE, new Map([[LINE, cells]])), legacy(glossed));
  });

  test('タブ区切り OFF·Plain 밖의 형식은 출력 그대로', () => {
    const cells = ['Cheolsu-NOM', '', 'eat-PST'];
    const gloss = { enabled: true, map: new Map([[LINE, cells]]) };
    const output = buildFormattedOutput(LINE, OPTS, 'plain', true, 'h2y', NO_OVERRIDES, gloss);
    assert.equal(mainCopy(LINE, gloss.map, { numbered: true, tabCopy: false }), output);
    assert.equal(rowCopy(cells, { numbered: true, tabCopy: false }), '(3) 철수가 밥을 먹었다\nchelswuka papul mekessta\nCheolsu-NOM  eat-PST');
    assert.match(rowCopy(cells, { format: 'latex' }), /^\\begin\{exe\}/);
  });
});

test('예문 행 복사의 번호 — 글로스가 없어도 첫 행에 붙고 열이 맞는다', () => {
  for (const gloss of [undefined, ['', '', '']]) {
    const text = rowCopy(gloss, { numbered: true });
    assert.equal(text, '(3)\t철수가\t밥을\t먹었다\n\tchelswuka\tpapul\tmekessta');
    assert.deepEqual(columns(text), [4, 4]);
    assert.equal(rowCopy(gloss, { numbered: true, tabCopy: false }), '(3) 철수가 밥을 먹었다\nchelswuka papul mekessta');
  }
});

describe('번역 줄은 나누지 않는다 (Plain + タブ区切り)', () => {
  const T = 'Cheolsu ate rice.';
  const translations = new Map([[LINE, T]]);
  const cells = ['Cheolsu-NOM', 'rice-ACC', 'eat-PST'];

  test('복사 버튼 — 글로스와 번역, 번역만', () => {
    assert.equal(
      mainCopy(LINE, new Map([[LINE, cells]]), { translations, numbered: true }),
      '(1)\t철수가\t밥을\t먹었다\n\tchelswuka\tpapul\tmekessta\n\tCheolsu-NOM\trice-ACC\teat-PST\n\t‘Cheolsu ate rice.’',
    );
    assert.equal(
      mainCopy(`${LINE}\n영희가 왔다`, new Map(), { translations }),
      '철수가\t밥을\t먹었다\nchelswuka\tpapul\tmekessta\n‘Cheolsu ate rice.’\n\n영희가\t왔다\nyenghuyka\twassta',
    );
  });

  test('예문 행 복사 — 번역만 있어도 번호는 첫 행', () => {
    assert.equal(
      rowCopy(undefined, { numbered: true, translation: T }),
      '(3)\t철수가\t밥을\t먹었다\n\tchelswuka\tpapul\tmekessta\n\t‘Cheolsu ate rice.’',
    );
  });

  test('시작 번호 — 복사 버튼과 예문 행 복사가 같은 번호를 쓴다', () => {
    const second = '영희가 왔다';
    const all = mainCopy(`${LINE}\n${second}`, new Map(), { translations: new Map([[second, 'T']]), numbered: 12 });
    assert.equal(all.split('\n\n')[1], '(13)\t영희가\t왔다\n\tyenghuyka\twassta\n\t‘T’');
    assert.equal(rowCopy(undefined, { numbered: 12, translation: T }).split('\n')[0], '(14)\t철수가\t밥을\t먹었다');
    assert.match(rowCopy(undefined, { numbered: 12, translation: T, format: 'markdown' }), /^\(14\)\n\|/);
    assert.match(rowCopy(undefined, { numbered: 12, format: 'markdown' }), /^\(14\)\n\|/);
  });

  test('편집을 끄거나 번역이 공백뿐이면 예전과 같다', () => {
    const plain = mainCopy(LINE, new Map(), { numbered: true });
    assert.equal(mainCopy(LINE, new Map(), { numbered: true, translations, enabled: false }), plain);
    assert.equal(mainCopy(LINE, new Map(), { numbered: true, translations: new Map([[LINE, '  ']]) }), plain);
    assert.equal(rowCopy(undefined, { numbered: true, translation: ' ' }), rowCopy(undefined, { numbered: true }));
  });

  test('일부만 골랐을 때 — 번역 줄의 공백은 그대로, 줄의 가운데부터 골라도', () => {
    const gloss = { enabled: true, map: new Map([[LINE, cells]]), translations };
    const output = buildFormattedOutput(`영희가 왔다\n${LINE}`, OPTS, 'plain', false, 'h2y', NO_OVERRIDES, gloss);
    const rows = new Set([quoteTranslation(T)]);
    const pick = (from, to) => {
      const start = output.indexOf(from);
      return tabbedSelection(output, start, output.indexOf(to, start) + to.length, rows);
    };
    assert.equal(pick('밥을', 'rice.’'), '밥을\t먹었다\nchelswuka\tpapul\tmekessta\nCheolsu-NOM\trice-ACC\teat-PST\n‘Cheolsu ate rice.’');
    assert.equal(pick('ate rice', 'rice'), 'ate rice');
    assert.equal(pick('eat-PST', 'Cheolsu ate'), 'eat-PST\n‘Cheolsu ate');
    assert.equal(pick('왔다', 'chelswuka papul'), '왔다\nyenghuyka\twassta\n\n철수가\t밥을\t먹었다\nchelswuka\tpapul');
    assert.equal(tabbedSelection(output, 0, output.length, new Set()), legacy(output));
  });
});

describe('buildGlossTable', () => {
  test('글로스가 붙은 예문이 없으면 null', () => {
    const map = new Map([[LINE, ['a', 'b', 'c']]]);
    assert.equal(buildGlossTable(LINE, OPTS, false, 'h2y', NO_OVERRIDES, { enabled: false, map }), null);
    assert.equal(buildGlossTable(LINE, OPTS, false, 'h2y', NO_OVERRIDES, { enabled: true, map: new Map() }), null);
    assert.equal(buildGlossTable('다른 문장', OPTS, false, 'h2y', NO_OVERRIDES, { enabled: true, map }), null);
    assert.equal(buildGlossTable('  ', OPTS, false, 'h2y', NO_OVERRIDES, { enabled: true, map }), null);
  });
});

// 내보내기 바는 이 둘을 보고 스위치를 흐리게 한다 — 실제 출력과 어긋나면 쓰이는 스위치를 못 누르게 된다 (2026-12-24)
describe('형식마다 쓰이는 스위치', () => {
  for (const format of ['plain', 'latex', 'markdown']) {
    for (const [name, map] of [['글로스 없음', new Map()], ['글로스 있음', new Map([[LINE, ['Cheolsu-NOM', 'rice-ACC', 'eat-PST-DECL']]])]]) {
      test(`${format}, ${name}: 예문 번호와 탭 구분이 결과를 바꾸는 형식에서만 쓰인다고 한다`, () => {
        const gloss = { enabled: map.size > 0, map };
        const output = (numbered) =>
          buildFormattedOutput(LINE, OPTS, format, numbered, 'h2y', NO_OVERRIDES, gloss);
        const copied = (tabCopy) => toClipboardText(output(0), format, tabCopy);
        assert.equal(usesNumbers(format), output(1) !== output(0));
        assert.equal(usesTabs(format), copied(true) !== copied(false));
      });
    }
  }
});
