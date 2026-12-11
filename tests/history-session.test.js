// 편집 세션과 결과를 사용한 시점의 기록 (src/lib/storage.ts recordHistory) (2026-12-12)
// App.tsx의 흐름을 흉내 낸다: 입력이 멈추면 500ms 뒤 recordHistory(초안, 세션), 결과를 사용한 시점(복사·다운로드·공유·
// 방향 전환·복원)에는 recordHistory(초안, 세션, true) 뒤 세션을 끊는다
// - 기록에서 복원했거나 방향을 바꿨다 돌아온 예문을 고쳐도 원래 기록이 남는다 (예전에는 덮어써 지워졌다)
// - 옵션만 바꾼 것도 기록에 반영된다 (예전에는 바꾸기 전 옵션이 남아 복원하면 다른 표기가 나왔다)
// - 뒤를 지운 상태로 복사하면 복사한 짧은 쪽도 남는다 (예전에는 긴 쪽만 남았다)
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
const { recordHistory, loadHistory, saveHistory } = await import('../src/lib/storage.ts');

const ON = { sep: '', labial: true };
const OFF = { sep: '', labial: false };

// App의 기록 흐름 — draft는 지금 화면의 입력·옵션·방향
function app() {
  let session = null;
  const draft = { text: '', opts: ON, direction: 'h2y' };
  return {
    draft,
    pause() {
      session = recordHistory(draft, session); // 입력이 멈춤 (디바운스)
    },
    type(text) {
      draft.text = text;
      this.pause();
    },
    use() {
      recordHistory(draft, session, true); // 복사·다운로드·공유·방향 전환·복원
      session = null;
    },
    // 기록에서 복원: 지금 입력을 확정한 뒤 그 기록의 입력·옵션으로 바꾸고, 디바운스가 기록한다
    restore(item) {
      this.use();
      Object.assign(draft, { text: item.text, opts: item.opts, direction: item.direction });
      this.pause();
    },
    // 방향 전환: 지금 입력을 확정하고 다른 방향의 초안으로
    switchTo(direction, text) {
      this.use();
      Object.assign(draft, { direction, text });
      this.pause();
    },
  };
}
const rows = () => loadHistory().map((h) => h.text);
const find = (text) => loadHistory().find((h) => h.text === text);

describe('결과를 사용한 기록이 이후의 편집으로 사라지지 않는다', () => {
  beforeEach(() => store.clear());

  test('기록에서 복원한 예문을 고쳐도 원래 기록이 남는다', () => {
    const a = app();
    a.type('철수가 밥을 먹었다');
    a.use();
    a.type('영희는 학교에 갔다');
    a.use();
    a.restore(find('철수가 밥을 먹었다'));
    a.type('철수가 밥을 먹었니?');
    assert.deepEqual(rows(), ['철수가 밥을 먹었니?', '철수가 밥을 먹었다', '영희는 학교에 갔다']);
    // 고친 쪽은 새 세션 — 이어서 고치면 그 항목만 갱신
    a.type('철수가 밥을 먹었니? 응');
    assert.deepEqual(rows(), ['철수가 밥을 먹었니? 응', '철수가 밥을 먹었다', '영희는 학교에 갔다']);
  });

  test('복사한 뒤 방향을 바꿨다 돌아와서 고쳐도 남는다', () => {
    const a = app();
    a.type('철수가 밥을 먹었다');
    a.use();
    a.switchTo('y2h', '');
    a.switchTo('h2y', '철수가 밥을 먹었다');
    a.type('철수가 밥을 먹었니?');
    assert.deepEqual(rows(), ['철수가 밥을 먹었니?', '철수가 밥을 먹었다']);
  });

  test('복사한 짧은 문장을 지웠다가 다시 입력해 이어 써도 남는다', () => {
    const a = app();
    a.type('철수가');
    a.use();
    a.type('');
    a.type('철수가');
    a.type('철수가 밥을 먹었다');
    assert.deepEqual(rows(), ['철수가 밥을 먹었다', '철수가']);
  });

  test('복원만 하고 고치지 않으면 항목이 늘지 않는다 (고정·태그 유지)', () => {
    const a = app();
    a.type('철수가 밥을 먹었다');
    a.use();
    const hist = loadHistory();
    hist[0].tags = ['예문'];
    saveHistory(hist);
    a.restore(find('철수가 밥을 먹었다'));
    a.use();
    assert.deepEqual(rows(), ['철수가 밥을 먹었다']);
    assert.deepEqual(loadHistory()[0].tags, ['예문']);
  });
});

describe('결과를 사용한 시점의 텍스트·옵션이 기록된다', () => {
  beforeEach(() => store.clear());

  test('옵션만 바꾸고 복사 — 바꾼 옵션으로 기록 (입력이 멈춘 뒤·곧바로 모두)', () => {
    const a = app();
    a.type('문법을 묻다');
    a.draft.opts = OFF;
    a.pause();
    a.use();
    assert.deepEqual(loadHistory().map((h) => [h.text, h.opts]), [['문법을 묻다', OFF]]);

    store.clear();
    const b = app();
    b.type('문법을 묻다');
    b.draft.opts = OFF;
    b.use(); // 500ms가 지나기 전에 복사
    assert.deepEqual(loadHistory().map((h) => [h.text, h.opts]), [['문법을 묻다', OFF]]);
  });

  test('구분자를 켜고 복사 — 그 구분자로 기록', () => {
    const a = app();
    a.type('한국어');
    a.draft.opts = { sep: '·', labial: true };
    a.use();
    assert.deepEqual(loadHistory().map((h) => [h.text, h.opts]), [['한국어', { sep: '·', labial: true }]]);
  });

  test('뒤를 지운 상태로 복사 — 복사한 짧은 쪽도 남는다 (지우는 동안은 긴 쪽만)', () => {
    const a = app();
    a.type('철수가 학교에 갔다.');
    a.type('철수가');
    assert.deepEqual(rows(), ['철수가 학교에 갔다.']);
    a.use();
    assert.deepEqual(rows(), ['철수가', '철수가 학교에 갔다.']);
  });

  test('바뀐 것 없이 다시 복사해도 항목이 늘지 않는다', () => {
    const a = app();
    a.type('철수가 학교에 갔다.');
    a.use();
    a.use();
    a.pause();
    a.use();
    assert.deepEqual(rows(), ['철수가 학교에 갔다.']);
  });
});
