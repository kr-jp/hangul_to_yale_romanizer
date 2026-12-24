// 원문과 글로스의 경계 기호 확인 (2026-12) — Leipzig 규칙 2: '-'와 '='는 원문과 글로스에 같은 수만큼, 같은 기호로 적는다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boundaryMismatch } from '../src/lib/gloss-check.ts';

const check = (cases) => {
  for (const [source, gloss, marks] of cases) {
    assert.deepEqual(boundaryMismatch(source, gloss), marks && { source: marks[0], gloss: marks[1] }, `${source} / ${gloss}`);
  }
};

test('경계의 수나 기호가 다르면 알린다', () => {
  check([
    ['haksayng=i-pnita', 'student-be.DECL', ['=-', '-']],
    ['kulay-ss-e', 'be.soPST-INT', ['--', '-']],
    ['먹-었-다', 'eat-PST-DECL-Q', ['--', '---']],
    ['밥-을', 'rice', ['-', '']],
    ['Mina=ka', 'Mina-NOM', ['=', '-']],
    ['cip=eyse-nun', 'house-LOC=TOP', ['=-', '-=']],
  ]);
});

test('맞으면 알리지 않는다', () => {
  check([
    ['haksayng=i-pnita.', 'student=be-DECL', null],
    ['「저-는', '1SG-TOP', null],
    ['ka-ss-ta', 'go-PST-DECL.PLAIN', null],
    ['mek-∅-nun', 'eat-PRS-ADN', null],
    ['mek-∅', 'eat-PRS', null],
    ['al.keyss-ta', 'know.will-DECL', null], // '.'은 형태소 경계가 아니다
    ['pap-ul', 'cooked rice-ACC', null],
  ]);
});

test('원문을 나누지 않았거나, 글로스를 아직 적지 않았으면 알리지 않는다', () => {
  check([
    ['밥을', 'rice-ACC', null],
    ['papul', 'rice-ACC', null],
    ['밥-을', '', null],
    ['밥-을', '  ', null],
    ['밥-을', '?', null],
  ]);
});

test('단어의 맨 앞뒤에 붙은 기호는 세지 않는다', () => {
  check([
    ['-ko', 'CONN', null],
    ['-ko', '-CONN', null],
    ['mek-', 'eat', null],
    ['-(u)n', 'ADN', null],
    ['=ung', 'yes', null],
    ['(-si-ess)', 'HON-PST', null],
    ['(-si-ess)', 'HON', ['-', '']],
  ]);
});

test('모양이 다른 하이픈과 전각 기호도 같은 기호로 센다', () => {
  check([
    ['밥-을', '飯－ACC', null],
    ['민아=가', 'ミナ＝が', null],
    ['민아＝가', 'Mina=NOM', null],
    ['ka-ss-ta', 'go–PST‑DECL', null],
  ]);
});
