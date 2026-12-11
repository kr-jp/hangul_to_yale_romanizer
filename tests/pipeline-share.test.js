// 변환 옵션과 공유·백업용 글로스 (src/lib/convert-pipeline.ts getOpts·collectShareGlosses) (2026-12-12)
// - getOpts: 구분자는 켰을 때만, 첫 글자만. 공유 URL의 s·히스토리의 sep가 이 값이다
// - collectShareGlosses: 지금 입력에 있는 줄의, 내용이 있는 글로스만 (같은 줄은 한 번). 공유 URL의 g·백업에 들어간다
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { collectShareGlosses, getOpts, splitLines } from '../src/lib/convert-pipeline.ts';

describe('getOpts', () => {
  test('구분자는 켰을 때만, 첫 글자만', () => {
    assert.equal(getOpts({ sepEnabled: false, sepChar: '·', labial: true }).sep, '');
    assert.equal(getOpts({ sepEnabled: true, sepChar: '·', labial: true }).sep, '·');
    assert.equal(getOpts({ sepEnabled: true, sepChar: '-.', labial: true }).sep, '-');
    assert.equal(getOpts({ sepEnabled: true, sepChar: '', labial: true }).sep, '');
  });

  test('양순음·하이픈 표시는 불리언으로 (하이픈 표시는 없으면 끔)', () => {
    assert.deepEqual(getOpts({ sepEnabled: false, sepChar: '', labial: true }), {
      sep: '',
      labial: true,
      keepHyphens: false,
    });
    assert.deepEqual(getOpts({ sepEnabled: true, sepChar: '.', labial: false, keepHyphens: true }), {
      sep: '.',
      labial: false,
      keepHyphens: true,
    });
  });
});

describe('collectShareGlosses', () => {
  const lines = splitLines('철수가 밥을 먹었다\n영희가 왔다\n철수가 밥을 먹었다');

  test('지금 입력에 있는 줄의, 내용이 있는 글로스만', () => {
    const glosses = new Map([
      ['철수가 밥을 먹었다', ['Cheolsu-NOM', '', 'eat-PST']],
      ['영희가 왔다', ['', ' ']], // 내용 없음
      ['지운 줄', ['x']], // 입력에 없는 줄
    ]);
    assert.deepEqual(collectShareGlosses(lines, glosses), { '철수가 밥을 먹었다': ['Cheolsu-NOM', '', 'eat-PST'] });
  });

  test('같은 줄은 한 번, 글로스가 없으면 빈 객체', () => {
    const glosses = new Map([['철수가 밥을 먹었다', ['a', 'b', 'c']]]);
    assert.deepEqual(Object.keys(collectShareGlosses(lines, glosses)), ['철수가 밥을 먹었다']);
    assert.deepEqual(collectShareGlosses(lines, new Map()), {});
    assert.deepEqual(collectShareGlosses([], glosses), {});
  });

  test('프로토타입 속성 이름과 같은 줄도 담는다', () => {
    const glosses = new Map([['toString', ['x']]]);
    assert.deepEqual(collectShareGlosses(['toString'], glosses), { toString: ['x'] });
  });
});
