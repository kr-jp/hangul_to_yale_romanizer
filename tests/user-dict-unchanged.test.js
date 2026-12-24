// 후보 창을 열고 아무것도 고치지 않은 채 적용(Enter)하면 사전이 바뀌지 않는다 (src/lib/user-dict.ts planCorrection) (2026-12-12)
// 예전에는 입력 칸의 초기값(describeToken().prefill)을 구간에 맞춰 나누면서 다른 값처럼 다뤄,
// 하이픈 없는 값의 전체 일치 항목이 구간 일치 규칙으로 바뀌고(다른 어절의 변환까지 달라짐), 엔진 결과와 같은 값의 항목이
// 지워지고, 지표 표기 [e1에서는 e → e 규칙이 생겼다
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { setFrequencyData } from '../src/converter/y2h.js';
import { describeToken, dictFromJSON, learnCorrection, planCorrection } from '../src/lib/user-dict.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const opts = (raw = null, extra = {}) => ({
  sep: '',
  labial: true,
  keepHyphens: false,
  dict: raw ? dictFromJSON(raw) : null,
  ...extra,
});
// 후보 창을 열자마자 적용 — 입력 칸에는 describeToken이 채운 값이 그대로 들어 있다
const applyUnchanged = (token, o) => planCorrection(token, describeToken(token, o).prefill, o);

describe('고치지 않고 적용하면 사전 변경 없음 (빈도 데이터 주입)', () => {
  before(() => {
    const data = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'syllable-freq.json'), 'utf8'));
    setFrequencyData({ syllable: data.u, bigram: data.b, word: data.w, piece: data.h, whole: data.a });
  });
  after(() => setFrequencyData({}));

  test('하이픈 없는 값의 전체 일치 항목은 구간 일치 규칙으로 바뀌지 않는다', () => {
    // 저장 형식 v2(whole)와 첫 배포 때의 키 이름(words) 모두
    for (const raw of [{ whole: { 'aphu-n': '아픈' } }, { words: { 'aphu-n': '아픈' } }]) {
      const o = opts(raw);
      assert.equal(describeToken('aphu-n', o).prefill, '아픈');
      assert.equal(applyUnchanged('aphu-n', o).kind, 'none');
      assert.equal(learnCorrection('aphu-n', '아픈', o), null);
    }
    assert.equal(applyUnchanged('Mali-nun', opts({ whole: { 'mali-nun': '마리는' } })).kind, 'none');
  });

  test('엔진 결과와 같은 값의 항목은 지워지지 않는다 (하이픈 표시 켬·끔)', () => {
    for (const keepHyphens of [false, true]) {
      const o = opts({ whole: { 'hankwuk-e': '한국어' } }, { keepHyphens });
      assert.equal(applyUnchanged('hankwuk-e', o).kind, 'none');
    }
  });

  test('지표 표기 [e1에서 e → e 규칙이 생기지 않는다', () => {
    assert.equal(describeToken('[e1', opts()).prefill, 'e');
    assert.equal(applyUnchanged('[e1', opts()).kind, 'none');
  });

  test('값을 실제로 바꾸면 전과 같이 규칙·되돌리기', () => {
    const o = opts({ whole: { 'tuli-n': '들인' } });
    // 하이픈으로 구간을 직접 나눠 입력 — 구간 일치 규칙이 되고, 그것을 가리던 전체 일치 항목은 지운다
    const p = planCorrection('tuli-n', '들이-ㄴ', o);
    assert.equal(p.kind, 'rule');
    assert.deepEqual(p.segment, {
      add: [{ scope: 'segment', key: 'tuli', value: '들이' }],
      remove: [{ scope: 'whole', key: 'tuli-n' }],
    });
    // 엔진 결과로 되돌리면 항목 삭제
    assert.deepEqual(planCorrection('tuli-n', '드린', o).revert, {
      add: [],
      remove: [{ scope: 'whole', key: 'tuli-n' }],
    });
  });
});
