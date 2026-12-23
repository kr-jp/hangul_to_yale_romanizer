// 글로스와 번역을 포함한 변환 기록 (src/lib/storage.ts recordHistory) — 앱의 상태(app-state.ts)와 함께 확인한다
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
});
const { recordHistory, loadHistory, saveHistory } = await import('../src/lib/storage.ts');
const { appReducer, initAppState } = await import('../src/lib/app-state.ts');
const { collectShareGlosses, collectShareTranslations } = await import('../src/lib/convert-pipeline.ts');
const { splitLines } = await import('../src/lib/input-text.ts');

// App.tsx의 기록 흐름 — 입력이나 글로스·번역을 고치고 멈추면 기록하고, 결과를 쓰면 확정한 뒤 세션을 끊는다
function app() {
  let state = initAppState({ search: '', hash: '', linkApplied: false });
  let sessionId = null;
  const record = (commit) => {
    const lines = splitLines(state.input, state.direction);
    sessionId = recordHistory(
      {
        text: state.input,
        opts: { sep: '', labial: state.labial[state.direction] },
        direction: state.direction,
        glosses: collectShareGlosses(lines, state.glosses),
        translations: collectShareTranslations(lines, state.translations),
      },
      sessionId,
      commit,
    );
  };
  const a = {
    get state() {
      return state;
    },
    do(action) {
      state = appReducer(state, action);
      record(false);
      return a;
    },
    type: (value) => a.do({ type: 'SET_INPUT', value, caret: value.length }),
    // 첫 줄의 단어에 차례로 (이미 그 값이면 건드리지 않는다)
    gloss(...glosses) {
      const lineKey = splitLines(state.input, state.direction)[0];
      glosses.forEach((value, tokenIndex) => {
        if (state.glosses.get(lineKey)?.[tokenIndex] !== value) a.do({ type: 'SET_GLOSS', lineKey, tokenIndex, value });
      });
      return a;
    },
    translate: (value, row = 0) =>
      a.do({ type: 'SET_TRANSLATION', lineKey: splitLines(state.input, state.direction)[row], value }),
    use() {
      record(true);
      sessionId = null;
      return a;
    },
    restore(item) {
      a.use();
      return a.do({ type: 'RESTORE_HISTORY', item });
    },
  };
  return a;
}
const LINE = '나는 밥을 먹었다';
const GLOSSES = ['나-TOP', '밥-ACC', '먹-PST-DECL'];
const rows = () => loadHistory().map((h) => [h.text, h.glosses]);

beforeEach(() => store.clear());

test('글로스를 붙이면 같은 기록에 담긴다', () => {
  app().type(LINE).gloss(...GLOSSES);
  assert.deepEqual(rows(), [[LINE, { [LINE]: GLOSSES }]]);
});

test('글로스를 쓰지 않으면 저장 형식이 그대로다', () => {
  app().type(LINE).use();
  const [item] = JSON.parse(store.get('yaleHistoryV1'));
  assert.deepEqual(Object.keys(item), ['id', 'text', 'opts', 'direction', 'ts', 'pinned', 'tags']);
});

test('탭을 닫은 뒤에도 기록에서 글로스까지 복원된다', () => {
  app().type(LINE).gloss(...GLOSSES);
  const later = app().restore(loadHistory()[0]);
  assert.equal(later.state.input, LINE);
  assert.deepEqual(later.state.glosses.get(LINE), GLOSSES);
  assert.equal(later.state.glossEnabled, true);
  later.use();
  assert.equal(rows().length, 1); // 복원만 하면 항목이 늘지 않는다
});

test('복사한 기록은 그 뒤에 글로스를 고쳐도 남는다', () => {
  app().type(LINE).gloss('나-TOP').use().gloss('1SG-TOP');
  assert.deepEqual(rows(), [
    [LINE, { [LINE]: ['1SG-TOP', '', ''] }],
    [LINE, { [LINE]: ['나-TOP', '', ''] }],
  ]);
});

test('같은 문장을 글로스 없이 다시 입력해도 글로스를 붙인 기록이 남는다', () => {
  app().type(LINE).gloss(...GLOSSES);
  app().type(LINE).use();
  assert.deepEqual(rows(), [
    [LINE, undefined],
    [LINE, { [LINE]: GLOSSES }],
  ]);
});

test('문장을 이어서 고치면 이어받은 글로스와 함께 갱신된다', () => {
  app().type(LINE).gloss(...GLOSSES).type(LINE + '.');
  assert.deepEqual(rows(), [[LINE + '.', { [LINE + '.']: GLOSSES }]]);
});

describe('뒤에서부터 지우는 동안', () => {
  const TWO = LINE + '\n철수가 왔다';

  test('글로스가 붙은 긴 쪽을 남긴다', () => {
    const a = app().type(TWO).gloss(...GLOSSES);
    for (let n = TWO.length - 1; n >= 4; n--) a.type(TWO.slice(0, n));
    assert.deepEqual(rows(), [[TWO, { [LINE]: GLOSSES }]]);
  });

  test('지운 뒤에 글로스를 고치면 고친 글로스를 기록한다', () => {
    app().type(TWO).gloss(...GLOSSES).type(LINE).gloss('1SG-TOP');
    assert.deepEqual(rows(), [[LINE, { [LINE]: ['1SG-TOP', '밥-ACC', '먹-PST-DECL'] }]]);
  });

  test('지운 상태로 복사하면 두 쪽 모두 남는다', () => {
    app().type(TWO).gloss(...GLOSSES).type(LINE).use();
    assert.deepEqual(rows(), [
      [LINE, { [LINE]: GLOSSES }],
      [TWO, { [LINE]: GLOSSES }],
    ]);
  });
});

describe('오래 쉬었다가', () => {
  const HOUR = 60 * 60 * 1000;

  test('글로스를 이어 붙이면 같은 기록, 문장을 고치면 새 기록', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 22) });
    const a = app().type(LINE).gloss('나-TOP');
    t.mock.timers.tick(HOUR);
    a.gloss('나-TOP', '밥-ACC');
    assert.deepEqual(rows(), [[LINE, { [LINE]: ['나-TOP', '밥-ACC', ''] }]]);
    t.mock.timers.tick(HOUR);
    a.type(LINE + '.');
    assert.deepEqual(rows().map(([text]) => text), [LINE + '.', LINE]);
  });
});

test('고정하거나 태그한 기록은 글로스를 고쳐도 바꾸지 않는다', () => {
  const a = app().type(LINE).gloss('나-TOP');
  const hist = loadHistory();
  hist[0].pinned = true;
  saveHistory(hist);
  a.gloss('1SG-TOP').gloss('I-TOP');
  assert.deepEqual(rows(), [
    [LINE, { [LINE]: ['나-TOP', '', ''] }],
    [LINE, { [LINE]: ['I-TOP', '', ''] }],
  ]);
});

describe('번역', () => {
  const saved = () => loadHistory().map((h) => [h.text, h.translations]);

  test('번역만 달아도 같은 기록에 담기고, 탭을 닫은 뒤에도 복원된다', () => {
    app().type(LINE).translate('I ate.');
    assert.deepEqual(saved(), [[LINE, { [LINE]: 'I ate.' }]]);
    assert.deepEqual(rows(), [[LINE, undefined]]);
    const later = app().restore(loadHistory()[0]);
    assert.equal(later.state.translations.get(LINE), 'I ate.');
    assert.equal(later.state.glossEnabled, true);
    later.use();
    assert.equal(saved().length, 1);
  });

  test('복사한 기록은 그 뒤에 번역을 고쳐도 남고, 번역 없이 다시 입력해도 남는다', () => {
    app().type(LINE).gloss('나-TOP').translate('A').use().translate('B');
    assert.deepEqual(saved(), [[LINE, { [LINE]: 'B' }], [LINE, { [LINE]: 'A' }]]);
    app().type(LINE).use();
    assert.deepEqual(saved().map(([, t]) => t), [undefined, { [LINE]: 'B' }, { [LINE]: 'A' }]);
  });

  test('뒤에서부터 지우는 동안은 긴 쪽을 남기고, 지운 뒤에 번역을 고치면 고친 것을 기록한다', () => {
    const TWO = LINE + '\n철수가 왔다';
    const a = app().type(TWO).translate('A').translate('B', 1);
    for (let n = TWO.length - 1; n >= LINE.length - 1; n--) a.type(TWO.slice(0, n));
    assert.deepEqual(saved(), [[TWO, { [LINE]: 'A', '철수가 왔다': 'B' }]]);
    a.type(LINE).translate('C');
    assert.deepEqual(saved(), [[LINE, { [LINE]: 'C' }]]);
  });

  test('오래 쉬었다가 번역을 달면 같은 기록', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 23) });
    const a = app().type(LINE);
    t.mock.timers.tick(60 * 60 * 1000);
    a.translate('A');
    assert.deepEqual(saved(), [[LINE, { [LINE]: 'A' }]]);
  });
});

test('저장된 글로스와 번역의 형식이 다르면 그 부분만 버린다', () => {
  const base = { id: 1, text: LINE, opts: { sep: '', labial: true }, direction: 'h2y', ts: '', pinned: false, tags: [] };
  const bad = { glosses: { [LINE]: ['a', null], 다른줄: 'x' }, translations: { [LINE]: 'A', 다른줄: 5 } };
  store.set('yaleHistoryV1', JSON.stringify([{ ...base, ...bad }, { ...base, id: 2, glosses: 5, translations: 'x' }]));
  assert.deepEqual(rows(), [
    [LINE, { [LINE]: ['a', ''] }],
    [LINE, undefined],
  ]);
  assert.deepEqual(loadHistory().map((h) => h.translations), [{ [LINE]: 'A' }, undefined]);
});
