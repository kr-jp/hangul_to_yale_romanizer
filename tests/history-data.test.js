// 저장된 기록 읽기와 태그 (src/lib/storage.ts loadHistory·addTagToHistoryItem·removeTagFromHistoryItem·getAllTags) (2026-12-12)
// - 형식이 다른 항목(확장 프로그램·손으로 고친 저장값)이 하나라도 있으면 정렬·태그 집계·기록에서 예외가 나 앱이 뜨지 않았다.
//   읽을 때 쓸 수 없는 항목은 버리고 나머지는 빠진 값을 채운다. 정상 항목·구버전 항목은 그대로
// - 태그 추가(앞뒤 공백 제거·빈 값 무시·중복 없음)·삭제, 모든 태그를 많이 쓴 순으로
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
});
const { addTagToHistoryItem, getAllTags, historyDirection, loadHistory, recordHistory, removeTagFromHistoryItem } =
  await import('../src/lib/storage.ts');

const KEY = 'yaleHistoryV1';
const seed = (items) => store.set(KEY, JSON.stringify(items));
const OK = {
  id: 1700000000000,
  text: '철수가',
  opts: { sep: '', labial: true },
  direction: 'h2y',
  ts: '2026-01-01T00:00:00.000Z',
  pinned: false,
  tags: [],
};

describe('형식이 다른 저장값', () => {
  beforeEach(() => store.clear());

  test('쓸 수 없는 항목은 버리고 나머지는 빠진 값을 채운다', () => {
    seed([
      null,
      5,
      'x',
      [],
      { ...OK, id: 'abc' },
      { ...OK, id: 2, text: 5 },
      { id: 3, text: 'opts 없음' },
      { ...OK, id: 4, tags: 5 },
      { ...OK, id: 5, tags: ['a', 7, 'b'], pinned: 'yes' },
      { ...OK, id: 6, opts: { sep: 1 }, direction: 'xx' },
      OK,
    ]);
    const hist = loadHistory();
    assert.deepEqual(
      hist.map((h) => h.id),
      [3, 4, 5, 6, OK.id],
    );
    assert.deepEqual(hist[0], { id: 3, text: 'opts 없음', opts: { sep: '', labial: true }, ts: '', pinned: false, tags: [] });
    assert.deepEqual(hist[1].tags, []);
    assert.deepEqual([hist[2].tags, hist[2].pinned], [['a', 'b'], false]);
    assert.deepEqual([hist[3].opts, hist[3].direction], [{ sep: '', labial: true }, undefined]);
  });

  test('손상된 항목이 있어도 정렬·태그 집계·기록이 된다', () => {
    seed([null, { ...OK, tags: 5 }]);
    assert.deepEqual(getAllTags(), []);
    const id = recordHistory({ text: '새 입력', opts: { sep: '', labial: true }, direction: 'h2y' }, null);
    assert.ok(Number.isFinite(id));
    assert.deepEqual(
      loadHistory().map((h) => h.text),
      ['새 입력', '철수가'],
    );
    assert.ok(!store.get(KEY).includes('null'));
  });

  test('id가 문자열인 항목이 있어도 새 기록의 id는 숫자', () => {
    seed([{ ...OK, id: 'abc' }]);
    const id = recordHistory({ text: '새 입력', opts: { sep: '', labial: true }, direction: 'h2y' }, null);
    assert.equal(typeof id, 'number');
    assert.equal(loadHistory()[0].id, id);
  });

  test('정상 항목은 저장된 그대로 (키 순서 포함 — 옵션 비교가 JSON 문자열 비교)', () => {
    seed([OK]);
    assert.equal(JSON.stringify(loadHistory()), JSON.stringify([OK]));
  });

  test('구버전 항목(tags·direction 없음)은 tags를 채우고 방향은 텍스트로 추정', () => {
    const legacy = { id: 1600000000000, text: 'hankwuke', opts: { sep: '', labial: true }, ts: '2020-09-13T12:26:40.000Z', pinned: true };
    seed([legacy]);
    const [h] = loadHistory();
    assert.deepEqual(h, { ...legacy, tags: [] });
    assert.equal(historyDirection(h), 'y2h');
  });
});

describe('태그', () => {
  beforeEach(() => store.clear());

  test('추가 — 앞뒤 공백 제거, 빈 값 무시, 중복 없음, 없는 항목은 그대로', () => {
    seed([OK]);
    addTagToHistoryItem(OK.id, '  예문 ');
    addTagToHistoryItem(OK.id, '예문');
    addTagToHistoryItem(OK.id, '   ');
    addTagToHistoryItem(OK.id, '');
    addTagToHistoryItem(999, '없음');
    assert.deepEqual(loadHistory()[0].tags, ['예문']);
  });

  test('구버전 항목에도 추가', () => {
    seed([{ id: 1, text: '가', opts: { sep: '', labial: true }, ts: '', pinned: false }]);
    addTagToHistoryItem(1, '음운');
    assert.deepEqual(loadHistory()[0].tags, ['음운']);
  });

  test('삭제 — 그 태그만', () => {
    seed([{ ...OK, tags: ['예문', '문법'] }]);
    removeTagFromHistoryItem(OK.id, '예문');
    removeTagFromHistoryItem(OK.id, '없는 태그');
    assert.deepEqual(loadHistory()[0].tags, ['문법']);
  });

  test('모든 태그 — 중복 없이 많이 쓴 순, 같으면 먼저 나온 순', () => {
    seed([
      { ...OK, id: 3, tags: ['문법', '예문'] },
      { ...OK, id: 2, tags: ['예문'] },
      { ...OK, id: 1, tags: ['음운'] },
    ]);
    assert.deepEqual(getAllTags(), ['예문', '문법', '음운']);
  });
});
