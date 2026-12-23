// 앱 상태 (src/lib/app-state.ts) — 여는 순간의 상태(공유 링크·초안), 기록 복원, 파일로 바뀐 입력 되돌리기, 공유 형식
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memoryStorage = () => {
  const data = new Map();
  return {
    data,
    full: false, // 용량 초과 흉내
    getItem: (k) => data.get(k) ?? null,
    setItem(k, v) {
      if (this.full) throw new DOMException('quota', 'QuotaExceededError');
      data.set(k, String(v));
    },
    removeItem: (k) => data.delete(k),
  };
};
const local = memoryStorage();
const session = memoryStorage();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local });
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session });

const { appReducer, canUndoFile, initAppState, toDraft, toShareState } = await import('../src/lib/app-state.ts');
const { readDraftRaw, writeDraftRaw, clearDraft, writeLabial } = await import('../src/lib/storage.ts');
const { encodeShareState, decodeShareState } = await import('../src/lib/url-codec.ts');
const { splitLines } = await import('../src/lib/input-text.ts');
const { EMPTY_DICT, dictFromJSON } = await import('../src/lib/user-dict.ts');

const open = (hash = '', linkApplied = false) => initAppState({ search: '', hash, linkApplied });
const run = (state, ...actions) => actions.reduce(appReducer, state);
const link = (share) =>
  '#s=' + encodeShareState({ d: 'h2y', i: '', l: true, s: '', se: false, il: true, f: 'plain', n: false, ...share });
const gloss = (lineKey, tokenIndex, value) => ({ type: 'SET_GLOSS', lineKey, tokenIndex, value });
const translation = (lineKey, value) => ({ type: 'SET_TRANSLATION', lineKey, value });
// 새로고침 — 초안을 저장하고 다시 연다
const reload = (state, hash) => {
  assert.ok(writeDraftRaw(toDraft(state)));
  return open(hash, true);
};

beforeEach(() => {
  local.data.clear();
  session.data.clear();
  session.full = false;
});

describe('초안 — 새로고침해도 하던 작업이 이어진다', () => {
  test('입력·글로스·번역·옵션·이번 세션의 사전·다른 방향의 입력과 글로스와 번역', () => {
    const state = run(
      open(),
      { type: 'SET_INPUT', value: '  나는 밥을 먹었다.\n\n철수가 왔다', caret: 0 },
      gloss('나는 밥을 먹었다.', 0, '나-TOP'),
      gloss('나는 밥을 먹었다.', 2, '먹-PST-DECL'),
      translation('철수가 왔다', 'Cheolsu came.'),
      { type: 'SET_DIRECTION', value: 'y2h' },
      { type: 'SET_INPUT', value: 'Mali-nun wass-ta', caret: 16 },
      gloss('Mali-nun wass-ta', 0, 'Mary-TOP'),
      translation('Mali-nun wass-ta', 'Mary came.'),
      { type: 'CHANGE_SESSION_DICT', change: { add: [{ scope: 'segment', key: 'mali', value: '마리' }] } },
      {
        type: 'SET_OPTION',
        patch: { labial: false, sepEnabled: false, sepChar: '··', glossEnabled: true, keepHyphens: true, interlinear: false, numbered: true, numberStart: 12 },
      },
      { type: 'SET_FORMAT', value: 'latex' },
    );
    const again = reload(state);
    assert.deepEqual(again, { ...state, drafts: { h2y: state.drafts.h2y, y2h: '' } });
    // 방향을 바꾸면 다른 방향의 입력과 글로스와 번역도 그대로 있다
    const h2y = appReducer(again, { type: 'SET_DIRECTION', value: 'h2y' });
    assert.equal(h2y.input, '  나는 밥을 먹었다.\n\n철수가 왔다');
    assert.deepEqual(h2y.glosses.get('나는 밥을 먹었다.'), ['나-TOP', '', '먹-PST-DECL']);
    assert.equal(h2y.translations.get('철수가 왔다'), 'Cheolsu came.');
  });

  test('비운 입력도 비운 채로 — 지운 내용이 되살아나지 않는다', () => {
    const state = run(open(), { type: 'SET_INPUT', value: '가나다', caret: 3 }, { type: 'SET_INPUT', value: '', caret: 0 });
    assert.equal(reload(state).input, '');
  });

  test('형식이 다른 초안은 무시하고 저장된 설정으로 연다', () => {
    local.setItem('yaleDirectionV1', 'y2h');
    for (const bad of ['', 'x', 'null', '5', '[]', '{}', '{"state":null}', '{"state":[1]}']) {
      session.setItem('yaleDraftV1', bad);
      const state = open();
      assert.equal(state.direction, 'y2h', bad);
      assert.equal(state.input, '', bad);
    }
    session.setItem('yaleDraftV1', '{"state":{"d":"h2y","i":7,"g":{"가":5},"t":{"가":["x"]}},"other":{}}');
    const state = open();
    assert.equal(state.input, '');
    assert.equal(state.drafts.y2h, '');
    assert.equal(state.glosses.size + state.translations.size, 0);
  });

  test('저장하지 못하면 예전 초안을 지운다 — 새로고침에서 옛 입력이 나오지 않게', () => {
    const first = run(open(), { type: 'SET_INPUT', value: '처음', caret: 2 });
    assert.ok(writeDraftRaw(toDraft(first)));
    session.full = true;
    assert.equal(writeDraftRaw(toDraft(appReducer(first, { type: 'SET_INPUT', value: '나중', caret: 2 }))), false);
    assert.equal(readDraftRaw(), null);
  });

  test('저장소를 막아 둔 브라우저에서도 예외가 나지 않는다', () => {
    const blocked = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get: blocked });
    try {
      assert.equal(readDraftRaw(), null);
      assert.equal(writeDraftRaw({}), false);
      clearDraft();
      assert.equal(open().input, '');
    } finally {
      Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session });
    }
  });
});

describe('공유 링크와 초안의 순서', () => {
  const hash = link({ i: '링크의 글' });
  const drafted = () => writeDraftRaw(toDraft(run(open(), { type: 'SET_INPUT', value: '이 탭의 글', caret: 5 })));

  test('처음 여는 링크는 초안보다 우선한다', () => {
    drafted();
    assert.equal(open(hash).input, '링크의 글');
  });

  test('링크를 열어 고치고 새로고침하면 고친 내용', () => {
    const edited = run(open(hash), { type: 'SET_INPUT', value: '링크의 글을 고쳤다', caret: 10 });
    assert.equal(reload(edited, hash).input, '링크의 글을 고쳤다');
  });

  test('이미 적용한 링크라도 초안이 없으면 링크를 쓴다', () => {
    assert.equal(open(hash, true).input, '링크의 글');
  });

  test('깨진 링크면 초안', () => {
    drafted();
    assert.equal(open('#s=%%%').input, '이 탭의 글');
  });

  test('링크의 설정은 그 탭에만 — 새로고침해도 그대로이고 새 탭은 저장된 설정으로 연다', () => {
    const settings = ({ direction, format, keepHyphens }) => ({ direction, format, keepHyphens });
    const linked = open(link({ d: 'y2h', i: 'mek-ta', f: 'latex', h: true }));
    assert.deepEqual(settings(linked), { direction: 'y2h', format: 'latex', keepHyphens: true });
    assert.deepEqual(settings(reload(linked)), settings(linked));
    assert.equal(local.data.size, 0);
    session.data.clear(); // 새 탭
    assert.deepEqual(settings(open()), { direction: 'h2y', format: 'plain', keepHyphens: false });
  });
});

describe('양순음 뒤의 u — 표기(h2y)는 고른 쪽을 기억하고 읽기(y2h)는 늘 ON에서 시작한다', () => {
  const toggle = (labial) => ({ type: 'SET_OPTION', patch: { labial } });
  const to = (value) => ({ type: 'SET_DIRECTION', value });

  test('새 탭의 표기는 저장된 쪽. 읽기까지 끄면 u로 적은 글의 mul이 믈이 되므로 따라가지 않는다', () => {
    assert.deepEqual(open().labial, { h2y: true, y2h: true });
    writeLabial(false);
    assert.deepEqual(open().labial, { h2y: false, y2h: true });
    local.setItem('yaleDirectionV1', 'y2h');
    assert.deepEqual(open().labial, { h2y: false, y2h: true });
  });

  test('스위치는 지금 방향의 것만 바꾸고, 다른 설정을 바꿔도 그대로다', () => {
    const off = run(open(), toggle(false), { type: 'SET_OPTION', patch: { numbered: true } });
    assert.deepEqual(off.labial, { h2y: false, y2h: true });
    assert.deepEqual(run(off, to('y2h'), toggle(false), to('h2y'), toggle(true)).labial, { h2y: true, y2h: false });
  });

  test('공유 링크로 연 탭은 링크의 표기로. 새로고침해도 그대로이고 새 탭은 저장된 쪽', () => {
    writeLabial(false);
    const linked = open(link({ i: '문제', l: true }));
    assert.deepEqual(linked.labial, { h2y: true, y2h: true });
    assert.deepEqual(reload(linked).labial, linked.labial);
    assert.deepEqual(reload(run(linked, to('y2h'))).labial, linked.labial);
    session.data.clear(); // 새 탭
    assert.deepEqual(open().labial, { h2y: false, y2h: true });
    assert.deepEqual(open(link({ d: 'y2h', i: 'mwul', l: false })).labial, { h2y: false, y2h: false });
  });

  test('기록을 복원하면 그 기록의 방향만 기록한 때로', () => {
    const item = (direction, labial) => ({ id: 1, text: '물', direction, opts: { sep: '', labial }, tags: [] });
    const restore = (state, i) => appReducer(state, { type: 'RESTORE_HISTORY', item: i }).labial;
    assert.deepEqual(restore(open(), item('h2y', false)), { h2y: false, y2h: true });
    assert.deepEqual(restore(run(open(), toggle(false)), item('y2h', false)), { h2y: false, y2h: false });
  });

  test('두 방향이 값 하나를 같이 쓰던 때의 초안은 그 값을 두 방향에', () => {
    const old = (l) => session.setItem('yaleDraftV1', JSON.stringify({ state: { d: 'h2y', i: '물', l }, other: 'mul' }));
    old(false);
    assert.deepEqual(open('', true).labial, { h2y: false, y2h: false });
    writeLabial(false);
    old(true);
    assert.deepEqual(open('', true).labial, { h2y: true, y2h: true });
  });
});

describe('기록 복원', () => {
  const item = (patch) => ({
    id: 1,
    text: '나는 밥을 먹었다\n철수가 왔다',
    opts: { sep: '', labial: true },
    direction: 'h2y',
    ts: '',
    pinned: false,
    tags: [],
    ...patch,
  });

  test('글로스가 있는 기록은 기록한 때의 글로스로 — 그 뒤에 붙인 글로스가 섞이지 않는다', () => {
    const state = run(
      open(),
      { type: 'SET_INPUT', value: '나는 밥을 먹었다\n철수가 왔다', caret: 0 },
      gloss('나는 밥을 먹었다', 0, 'NEW'),
      gloss('철수가 왔다', 0, 'NEW'),
      { type: 'RESTORE_HISTORY', item: item({ glosses: { '나는 밥을 먹었다': ['나-TOP', '', ''] } }) },
    );
    assert.deepEqual(splitLines(state.input, 'h2y').map((l) => state.glosses.get(l)), [['나-TOP', '', ''], undefined]);
    assert.equal(state.glossEnabled, true); // 글로스 행이 꺼져 있으면 복원한 글로스가 보이지 않는다
  });

  test('글로스가 없는 기록은 이 줄에 붙여 둔 글로스를 지우지 않는다', () => {
    const state = run(
      open(),
      { type: 'SET_INPUT', value: '철수가 왔다', caret: 0 },
      gloss('철수가 왔다', 0, 'Chelswu-NOM'),
      { type: 'SET_INPUT', value: '', caret: 0 },
      { type: 'RESTORE_HISTORY', item: item() },
    );
    assert.deepEqual(state.glosses.get('철수가 왔다'), ['Chelswu-NOM', '']);
    assert.equal(state.glossEnabled, false);
  });

  test('번역도 글로스와 따로 — 번역이 있는 기록이면 그때의 번역으로, 없으면 지금 번역을 둔다', () => {
    const before = run(
      open(),
      { type: 'SET_INPUT', value: '나는 밥을 먹었다\n철수가 왔다', caret: 0 },
      gloss('철수가 왔다', 0, 'NEW'),
      translation('나는 밥을 먹었다', 'NEW'),
      translation('철수가 왔다', 'NEW'),
    );
    const restored = appReducer(before, { type: 'RESTORE_HISTORY', item: item({ translations: { '철수가 왔다': 'OLD' } }) });
    assert.deepEqual([...restored.translations], [['철수가 왔다', 'OLD']]);
    assert.deepEqual(restored.glosses.get('철수가 왔다'), ['NEW', '']);
    assert.equal(restored.glossEnabled, true);
    const kept = appReducer(before, { type: 'RESTORE_HISTORY', item: item({ glosses: { '철수가 왔다': ['OLD', ''] } }) });
    assert.deepEqual([...kept.translations.values()], ['NEW', 'NEW']);
  });

  test('다른 방향의 기록이면 지금 입력은 그 방향에 보관한다', () => {
    const state = run(
      open(),
      { type: 'SET_DIRECTION', value: 'y2h' },
      { type: 'SET_INPUT', value: 'mek-ta', caret: 6 },
      { type: 'RESTORE_HISTORY', item: item() },
    );
    assert.equal(state.direction, 'h2y');
    assert.equal(appReducer(state, { type: 'SET_DIRECTION', value: 'y2h' }).input, 'mek-ta');
  });
});

describe('파일을 불러와 바뀐 입력 되돌리기', () => {
  const type = (value, caret = value.length) => ({ type: 'SET_INPUT', value, caret });
  const load = (text) => ({ type: 'LOAD_FILE', text });
  const undo = { type: 'UNDO_FILE' };
  const LINE = '나는 밥을 먹었다';
  const glossed = () =>
    run(open(), type(LINE), gloss(LINE, 1, '밥-ACC'), translation(LINE, 'I ate rice.'), type('나는 찬밥을 먹었다', 4));

  test('입력과 글로스와 번역이 불러오기 전으로 돌아온다', () => {
    const before = glossed(); // '찬'을 붙여 써서 '밥을'의 글로스가 잠시 자리를 잃었다
    assert.equal(before.detachedGlosses.length, 1);
    const loaded = run(before, load('파일의 글'));
    assert.equal(loaded.input, '파일의 글');
    assert.deepEqual([loaded.detachedGlosses, loaded.detachedTranslations], [[], []]);
    assert.deepEqual(run(loaded, undo), before);
    const spaced = '나는 찬 밥을 먹었다';
    assert.deepEqual(run(loaded, undo, type(spaced, 5)).glosses.get(spaced), ['', '', '밥-ACC', '']);
  });

  test('비어 있던 입력에 불러왔으면 되돌릴 것이 없다', () => {
    for (const input of ['', ' \n ']) {
      const loaded = run(open(), type(input), load('파일의 글'));
      assert.equal(canUndoFile(loaded), false);
      assert.equal(run(loaded, undo), loaded);
    }
  });

  test('Ctrl+Z는 불러온 그대로일 때만 — 그 뒤에 친 것은 브라우저가 되돌린다', () => {
    const loaded = run(open(), type('전에 쓴 글'), load('첫 줄\r\n둘째 줄'));
    assert.equal(canUndoFile(loaded), true);
    const edited = run(loaded, type('첫 줄\n둘째 줄!'));
    assert.equal(canUndoFile(edited), false);
    assert.equal(canUndoFile(run(edited, type('첫 줄\n둘째 줄'))), true);
    // 알림의 버튼은 고친 뒤에도 되돌린다
    assert.equal(run(edited, undo).input, '전에 쓴 글');
  });

  test('파일을 잇달아 불러왔으면 한 번에 하나씩', () => {
    const twice = run(open(), type('전에 쓴 글'), load('가'), load('나'));
    const once = run(twice, undo);
    assert.equal(once.input, '가');
    assert.equal(canUndoFile(once), true);
    const back = run(once, undo);
    assert.equal(back.input, '전에 쓴 글');
    assert.equal(canUndoFile(back), false);
  });

  test('파일의 줄에 단 글로스와 번역은 되돌려도 남아, 다시 불러오면 이어 쓴다', () => {
    const back = run(glossed(), load('철수가 왔다'), gloss('철수가 왔다', 0, 'NOM'), translation('철수가 왔다', 'T'), undo);
    const again = run(back, load('철수가 왔다'));
    assert.deepEqual(again.glosses.get('철수가 왔다'), ['NOM', '']);
    assert.equal(again.translations.get('철수가 왔다'), 'T');
  });

  test('방향을 바꾸거나 기록·링크를 열거나 새로고침하면 되돌리지 않는다', () => {
    const loaded = run(open(), type('전에 쓴 글'), load('파일의 글'));
    const item = { id: 1, text: '파일의 글', opts: { sep: '', labial: true }, direction: 'h2y', ts: '', pinned: false, tags: [] };
    const share = { d: 'h2y', i: '파일의 글', l: true, s: '', se: false, il: true, f: 'plain', n: false };
    for (const action of [{ type: 'SET_DIRECTION', value: 'y2h' }, { type: 'RESTORE_HISTORY', item }, { type: 'APPLY_SHARE', share }]) {
      assert.equal(run(loaded, action).fileUndo, null, action.type);
    }
    assert.equal(reload(loaded).fileUndo, null);
  });
});

describe('공유 형식', () => {
  test('기본값인 선택 키는 싣지 않는다 (예전 링크와 같은 모양)', () => {
    const state = run(open(), { type: 'SET_INPUT', value: '가', caret: 1 });
    assert.equal(
      JSON.stringify(toShareState(state, { sep: '', glosses: {}, translations: {}, dict: EMPTY_DICT })),
      '{"d":"h2y","i":"가","l":true,"s":"","se":false,"il":true,"f":"plain","n":false}',
    );
  });

  test('링크를 만들고 열면 같은 상태', () => {
    const dict = dictFromJSON({ segment: { mali: '마리' }, whole: { 'ki-ka': '키-가' } });
    const state = run(
      open(),
      { type: 'SET_DIRECTION', value: 'y2h' },
      { type: 'SET_INPUT', value: 'Mali-nun ki-ka', caret: 14 },
      gloss('Mali-nun ki-ka', 1, 'height-NOM'),
      translation('Mali-nun ki-ka', 'Mary is ‘tall’'),
      { type: 'SET_OPTION', patch: { glossEnabled: true, keepHyphens: true, numbered: true, numberStart: 12 } },
    );
    const share = toShareState(state, {
      sep: '',
      glosses: { 'Mali-nun ki-ka': ['', 'height-NOM'] },
      translations: { 'Mali-nun ki-ka': 'Mary is ‘tall’' },
      dict,
    });
    const opened = open('#s=' + encodeShareState(share));
    assert.deepEqual(opened, { ...state, sessionDict: dict, drafts: { h2y: '', y2h: '' } });
    assert.deepEqual(decodeShareState('', '#s=' + encodeShareState(share)), share);
  });

  test('PDF 글자를 정리하지 않던 때의 링크에서도 글로스와 번역을 찾는다', () => {
    const line = '학생\u2011이 왔다';
    const state = open(link({ i: line, ge: true, g: { [line]: ['student-NOM', 'come-PST-DECL'] }, t: { [line]: 'T' } }));
    assert.deepEqual(splitLines(state.input, 'h2y').map((l) => state.glosses.get(l)), [['student-NOM', 'come-PST-DECL']]);
    assert.deepEqual(splitLines(state.input, 'h2y').map((l) => state.translations.get(l)), ['T']);
  });
});
