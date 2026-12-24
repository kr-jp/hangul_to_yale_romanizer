// 화면 문구 — 두 언어가 서로 맞고, 다른 언어가 섞이지 않았는지 본다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import messages from '../src/i18n/messages.json' with { type: 'json' };

const { ja, ko } = messages;

test('두 언어에 같은 문구가 있고, 값이 들어가는 자리({n} 등)도 같다', () => {
  assert.deepEqual(Object.keys(ko).sort(), Object.keys(ja).sort());
  const slots = (text) => (text.match(/\{\w+\}/g) || []).sort();
  for (const key of Object.keys(ja)) assert.deepEqual(slots(ko[key]), slots(ja[key]), key);
});

test('일본어 문구에 한글이, 한국어 문구에 일본어가 섞이지 않는다', () => {
  // 글자 자체를 가리키는 것만 예외 — 다른 언어의 이름, 입력할 한글의 예, 자모 ㅇ
  const mixed = (texts, letters) => Object.keys(texts).filter((key) => letters.test(texts[key]));
  assert.deepEqual(mixed(ja, /[ㄱ-ㆎ가-힣]/).sort(), ['dictHangulPlaceholder', 'langToggle', 'refNote']);
  assert.deepEqual(mixed(ko, /[぀-ヿ一-鿿、。「」]/), ['langToggle']);
});
