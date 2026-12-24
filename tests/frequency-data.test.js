// 빈도 데이터 내려받기 (src/lib/frequency-data.ts) — 실패를 알리고, 다시 부르면 새로 받는다
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reverseConvert, setFrequencyData } from '../src/converter/y2h.js';

const JSON_TEXT = readFileSync(new URL('../data/syllable-freq.json', import.meta.url), 'utf8');
const ok = (body) => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
const convert = (text) => reverseConvert(text, { labial: true });

// 모듈이 내려받은 상태를 기억하므로 테스트마다 새로 불러온다
let seq = 0;
const fresh = () => import(`../src/lib/frequency-data.ts?${++seq}`);

const realFetch = globalThis.fetch;
let requests;
// 요청마다 차례로 응답한다. 함수면 호출한 결과를 쓴다
function serve(...responses) {
  requests = [];
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    const next = responses.shift();
    assert.ok(next, '예상하지 않은 요청');
    return typeof next === 'function' ? next() : next;
  };
}

beforeEach(() => setFrequencyData());
afterEach(() => {
  globalThis.fetch = realFetch;
  setFrequencyData();
});

test('받은 데이터를 엔진에 넣고, Worker에 넘길 값으로도 내준다', async () => {
  const { loadFrequencyData, frequencyTables } = await fresh();
  serve(ok(JSON_TEXT));
  assert.equal(frequencyTables(), null);
  assert.notEqual(convert('yenge'), '영어'); // 데이터가 없을 때의 결과
  await loadFrequencyData();
  assert.equal(convert('yenge'), '영어');
  assert.match(requests[0], /\/data\/syllable-freq\.json$/);
  const { u, b, w, a, h } = JSON.parse(JSON_TEXT);
  assert.deepEqual(frequencyTables(), { syllable: u, bigram: b, word: w, piece: h, whole: a });
});

test('동시에 여러 번 불러도, 받은 뒤에 또 불러도 요청은 한 번', async () => {
  const { loadFrequencyData } = await fresh();
  serve(ok(JSON_TEXT));
  await Promise.all([loadFrequencyData(), loadFrequencyData()]);
  await loadFrequencyData();
  assert.equal(requests.length, 1);
});

describe('실패하면 거절하고 엔진에 아무것도 넣지 않으며, 다시 부르면 새로 받는다', () => {
  const failures = {
    '연결할 수 없음': () => Promise.reject(new TypeError('Failed to fetch')),
    '404 (새 버전이 배포되어 예전 파일이 없음)': () => new Response('Not Found', { status: 404 }),
    '503': () => new Response(JSON_TEXT, { status: 503 }),
    '200이지만 HTML (공용 와이파이의 로그인 화면)': () => ok('<!doctype html><title>Login</title>'),
    '빈 응답': () => ok(''),
    '도중에 끊긴 응답': () => ok(JSON_TEXT.slice(0, 500_000)),
    '형식이 다른 JSON': () => ok('{"error":"unavailable"}'),
    '일부가 빈 JSON': () => ok('{"u":{"가":-1},"b":{"가나":-1},"w":{"가나":1},"a":{"1":"가나"},"h":{}}'),
  };
  for (const [name, failure] of Object.entries(failures)) {
    test(name, async () => {
      const { loadFrequencyData, frequencyTables } = await fresh();
      serve(failure, failure, ok(JSON_TEXT));
      await assert.rejects(loadFrequencyData());
      await assert.rejects(loadFrequencyData());
      assert.equal(frequencyTables(), null);
      assert.notEqual(convert('yenge'), '영어');
      await loadFrequencyData();
      assert.equal(convert('yenge'), '영어');
      assert.equal(requests.length, 3);
    });
  }
});
