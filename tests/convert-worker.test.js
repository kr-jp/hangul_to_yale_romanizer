// 대량 입력의 Worker 경로와 동기 경로의 결과 일치 (src/lib/convert.worker.ts) (2026-12-12)
// 3만 자를 넘는 입력은 useConvertedOutput이 Worker로 보낸다. 메시지로 복제된 값(Map → 항목 배열, 사용자 사전)을 Worker가
// 되살려 같은 결과를 내는지 — 형식·방향·번호·구분자·양순음·하이픈 표시·글로스·번역·사용자 사전·예전 공유 URL의 선택.
// 빈도 데이터는 첫 Yale→한글 요청에 실어 보낸다 (여기서는 동기 경로와 같은 엔진 모듈에 들어간다)
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Worker 전역(self) 흉내 — onmessage는 Worker 모듈이 채운다
const posted = [];
globalThis.self = { onmessage: null, postMessage: (msg) => posted.push(msg) };
await import('../src/lib/convert.worker.ts');
const { buildFormattedOutput } = await import('../src/lib/convert-pipeline.ts');
const { dictFromJSON } = await import('../src/lib/user-dict.ts');
const { findLabels } = await import('../src/lib/example-labels.ts');
const { splitLines } = await import('../src/lib/input-text.ts');

let seq = 0;
// useConvertedOutput이 보내는 메시지 그대로 (postMessage처럼 구조적 복제를 거친다)
async function viaWorker(p) {
  const msg = {
    id: ++seq,
    text: p.text,
    opts: p.opts,
    format: p.format,
    numbered: p.numbered,
    direction: p.direction,
    overrides: [...p.overrides],
    gloss: { enabled: p.glossEnabled, entries: [...p.glosses], translations: [...p.translations] },
    freq: p.freq ?? null,
  };
  await globalThis.self.onmessage({ data: structuredClone(msg) });
  const res = posted.find((r) => r.id === msg.id);
  assert.ok(res, 'Worker가 응답하지 않음');
  return res.output;
}
const viaSync = (p) =>
  buildFormattedOutput(p.text, p.opts, p.format, p.numbered, p.direction, p.overrides, {
    enabled: p.glossEnabled,
    map: p.glosses,
    translations: p.translations,
  });

const base = {
  opts: { sep: '', labial: true, keepHyphens: false, dict: null },
  numbered: false,
  overrides: new Map(),
  glossEnabled: false,
  glosses: new Map(),
  translations: new Map(),
};

describe('Worker 경로 = 동기 경로', () => {
  before(async () => {
    // 첫 Yale→한글 요청에 실린 빈도 데이터를 엔진에 넣는다 — 데이터가 없으면 yenge → 여어
    const d = JSON.parse(readFileSync(new URL('../data/syllable-freq.json', import.meta.url), 'utf8'));
    const freq = { syllable: d.u, bigram: d.b, word: d.w };
    assert.equal(await viaWorker({ ...base, text: 'yenge', format: 'plain', direction: 'y2h', freq }), '영어');
  });

  const Y2H = 'Chelswu-ka  chayk-ul ilk-ess-ta.\n\nMali-nun hankwuk-e-lul kongpu-ha-n-ta\n[e1 kulemulo, aphu-n salam';
  const H2Y = '철수가  책을 읽었다.\n\n영희는 한국어를 공부한다\n문법을 묻다';
  const dict = dictFromJSON({ segment: { mali: '마리', kulemulo: '그러므로' }, whole: { 'aphu-n': '아픈' } });
  const cases = [];
  for (const format of ['plain', 'latex', 'markdown']) {
    for (const numbered of [false, true]) {
      cases.push([`h2y ${format}${numbered ? ' 번호' : ''}`, { text: H2Y, direction: 'h2y', format, numbered }]);
      cases.push([`y2h ${format}${numbered ? ' 번호' : ''}`, { text: Y2H, direction: 'y2h', format, numbered }]);
    }
  }
  cases.push(['h2y 구분자·양순음 끔', { text: H2Y, direction: 'h2y', format: 'plain', opts: { sep: '·', labial: false, keepHyphens: false, dict: null } }]);
  cases.push(['y2h 사용자 사전·하이픈 표시', { text: Y2H, direction: 'y2h', format: 'plain', opts: { sep: '', labial: true, keepHyphens: true, dict } }]);
  const LABELED = '(1) a. Mina-ka ka-ss-ta\n    b. Mina-ka ca-ss-ta';
  const labeled = { ...base.opts, labels: new Set(findLabels(splitLines(LABELED, 'y2h'))) };
  cases.push(['y2h 줄머리의 번호', { text: LABELED, direction: 'y2h', format: 'plain', opts: labeled }]);
  cases.push(['y2h 예전 공유 URL의 선택', { text: Y2H, direction: 'y2h', format: 'markdown', overrides: new Map([['Chelswu-ka', '철수가']]) }]);
  cases.push([
    'h2y 글로스 (Plain·LaTeX)',
    {
      text: H2Y,
      direction: 'h2y',
      format: 'latex',
      numbered: true,
      glossEnabled: true,
      glosses: new Map([['영희는 한국어를 공부한다', ['Yenghuy-TOP', 'Korean-ACC', 'study-PRS']]]),
    },
  ]);

  cases.push(['h2y plain 번호 12부터', { text: H2Y, direction: 'h2y', format: 'plain', numbered: 12 }]);
  cases.push([
    'y2h 번역만',
    { text: Y2H, direction: 'y2h', format: 'plain', glossEnabled: true, translations: new Map([['Mali-nun hankwuk-e-lul kongpu-ha-n-ta', 'Mary studies Korean.']]) },
  ]);

  for (const [name, p] of cases) {
    test(name, async () => {
      const params = { ...base, ...p };
      const expected = viaSync(params);
      assert.ok(expected.length > 0);
      assert.equal(await viaWorker(params), expected);
    });
  }

  test('사용자 사전이 실제로 적용된 결과', async () => {
    const out = await viaWorker({ ...base, text: 'Mali-nun aphu-n', direction: 'y2h', format: 'plain', opts: { ...base.opts, dict } });
    assert.equal(out, '마리는 아픈');
  });

  test('번역이 실제로 들어간 결과', async () => {
    const translations = new Map([['영희가 왔다', 'Yeonghui came.']]);
    const out = await viaWorker({ ...base, text: '영희가 왔다', direction: 'h2y', format: 'plain', glossEnabled: true, translations });
    assert.equal(out, '영희가 왔다\nyenghuyka wassta\n‘Yeonghui came.’');
  });

  test('줄머리의 번호가 실제로 그대로 남은 결과', async () => {
    const out = await viaWorker({ ...base, text: LABELED, direction: 'y2h', format: 'plain', opts: labeled });
    assert.equal(out, '(1) a. 미나가 갔다\n    b. 미나가 잤다');
  });
});
