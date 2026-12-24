// 줄머리의 번호 찾기 (src/lib/example-labels.ts) — a. / (i) / A:는 Yale 표기와 글자가 같아 근거가 있을 때만 번호로 본다
// 근거: 같은 모양의 앞뒤 번호로 시작하는 줄이 있다 (a.와 b.), 괄호로 묶은 예문 번호 바로 뒤의 첫 번호다 ((1) a.)
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findLabels } from '../src/lib/example-labels.ts';
import { buildFormattedOutput, buildGlossTable } from '../src/lib/convert-pipeline.ts';
import { splitLines } from '../src/lib/input-text.ts';
import { setFrequencyData } from '../src/converter/y2h.js';

const labelsIn = (text) => findLabels(splitLines(text, 'y2h'));
// 줄머리만 다른 줄들. glued는 번호 뒤를 띄우지 않은 것
const list = (...heads) => heads.map((h) => `${h} Mina-ka ka-ss-ta.`).join('\n');
const glued = (...heads) => heads.map((h) => `${h}Mina-ka ka-ss-ta.`).join('\n');
const nextOf = (label) => label.replace('a', 'b').replace('A', 'B');

describe('앞뒤 번호로 시작하는 줄이 있으면 번호', () => {
  test('번호의 모양 — 괄호, 마침표, 쌍점, 대문자, 전각, 프라임', () => {
    for (const shape of ['a.', '(a)', 'a)', '[a]', 'A.', '(A)', 'A:', 'a:', '（a）', 'a．', 'A：', "a'.", "(a')", '(a′)']) {
      assert.deepEqual(labelsIn(list(shape, nextOf(shape))), [shape]);
      assert.deepEqual(labelsIn(list(nextOf(shape), shape)), [shape]); // 순서는 상관없다
    }
  });

  test('전각 구두점과 쌍점은 뒤를 띄우지 않아도 번호, 반각 괄호와 마침표는 띄워야 번호', () => {
    for (const label of ['a．', '（a）', 'a）', 'A：', 'A:']) assert.deepEqual(labelsIn(glued(label, nextOf(label))), [label]);
    for (const label of ['a.', '(a)', 'a)', '[a]']) {
      assert.deepEqual(labelsIn(glued(label, nextOf(label))), []);
      assert.deepEqual(labelsIn(glued(`${label}*`, `${nextOf(label)}?`)), [label]); // 문법성 표시는 붙어도 된다
    }
  });

  test('닫는 괄호 뒤의 구두점은 번호의 표기에 넣지 않는다', () => {
    assert.deepEqual(labelsIn(list('(a).', '(b).')), ['(a)']);
    assert.deepEqual(labelsIn(list('(a):', '(b)')), ['(a)']);
  });

  test('한글로 변환될 번호만 찾는다', () => {
    assert.deepEqual(labelsIn(list('a.', 'b.', 'c.', 'd.', 'e.', 'f.', 'g.', 'h.', 'i.', 'j.')), ['a.', 'e.', 'i.']);
    assert.deepEqual(labelsIn(list('(i)', '(ii)', '(iii)', '(iv)', '(v)')), ['(i)', '(ii)', '(iii)']);
    assert.deepEqual(labelsIn(list('I.', 'II.', 'III.')), ['I.', 'II.', 'III.']);
  });

  test('사이에 다른 줄이 있거나 앞에 숫자가 있어도 된다', () => {
    assert.deepEqual(labelsIn('(1)\na. Mina-ka ka-ss-ta.\nM-NOM go-PST-DECL\n\nb. Mina-ka o-ass-ta.'), ['a.']);
    assert.deepEqual(labelsIn(list('1. a.', '2. b.')), ['a.']);
    assert.deepEqual(labelsIn(list('01 A:', '02 B:')), ['A:']);
    assert.deepEqual(labelsIn(list('(3) a. (i)', '(ii)', 'b.')), ['a.', '(i)', '(ii)']); // 겹친 번호
  });

  test('프라임이 붙은 번호는 프라임이 없는 번호와 같은 목록', () => {
    assert.deepEqual(labelsIn(list('a.', "a'.", 'b.', "b'.")), ['a.', "a'."]);
    assert.deepEqual(labelsIn(list("a'.", 'b.')), ["a'."]);
  });
});

describe('괄호로 묶은 예문 번호 바로 뒤의 첫 번호', () => {
  test('앞뒤 번호가 없어도 번호', () => {
    for (const [head, label] of [
      ['(1) a.', 'a.'], ['[12] a.', 'a.'], ['(3) (a)', '(a)'], ['(4) i.', 'i.'], ['(4) (i)', '(i)'],
      ["(1') a.", 'a.'], ['（１） a.', 'a.'], ['(5) A:', 'A:'],
    ]) {
      assert.deepEqual(labelsIn(list(head)), [label], head);
    }
  });

  test('첫 번호가 아니거나 예문 번호가 아니면 번호로 보지 않는다', () => {
    for (const head of [
      '(1) e.', // 예문은 e부터 시작하지 않는다 — 어.
      '(1) a:', // 길게 끈 소리 — 아:
      '12 a.', '1. a.', // 전사의 줄 번호
      '(0.5) a.', 'B: (1.2) a.', // 전사의 쉼
      '(1) kulem a.',
      '(1) (i)na', '(1) i.cey', // 낱말의 일부
    ]) {
      assert.deepEqual(labelsIn(list(head)), [], head);
    }
  });
});

describe('근거가 없으면 한국어로 본다', () => {
  test('대화의 감탄사', () => {
    assert.deepEqual(labelsIn('A: eti ka-ni?\nB: a. hakkyo-ey.\nA: e. kulay.\nB: i. salam-un?'), ['A:']); // 화자 표시만
    assert.deepEqual(labelsIn('a. kulay.\ne. alasse.\no. cincca?\nu. chwuwe.'), []);
  });

  test('모양이 다르거나, 줄 가운데에 있거나, 이어지지 않는 번호는 근거가 되지 않는다', () => {
    assert.deepEqual(labelsIn(list('a.', '(b)')), []);
    assert.deepEqual(labelsIn(list('a.', 'b)')), []);
    assert.deepEqual(labelsIn(list('a.', 'B.')), []);
    assert.deepEqual(labelsIn(list('a.', 'c.')), []);
    assert.deepEqual(labelsIn('a. kulay.\nMina b. 1990'), []);
    assert.deepEqual(labelsIn(list('o.', 'p.')), []); // 쪽수의 p.
  });

  test('번호의 모양이 아닌 말', () => {
    assert.deepEqual(labelsIn(list('a', 'b')), []);
    assert.deepEqual(labelsIn(list('a...', 'b...')), []);
    assert.deepEqual(labelsIn(list('ai.', 'b.', 'ka.')), []);
    assert.deepEqual(labelsIn(''), []);
  });
});

describe('앱과 같은 순서로 변환 — 줄에서 번호를 찾아 옵션으로 넘긴다', () => {
  before(() => {
    const d = JSON.parse(readFileSync(new URL('../data/syllable-freq.json', import.meta.url), 'utf8'));
    setFrequencyData({ syllable: d.u, bigram: d.b, word: d.w, piece: d.h, whole: d.a });
  });
  after(() => setFrequencyData({}));

  const optsFor = (text, extra) => ({ sep: '', labial: true, keepHyphens: false, dict: null, labels: new Set(labelsIn(text)), ...extra });
  const output = (text, format = 'plain', extra = {}) =>
    buildFormattedOutput(text, optsFor(text, extra), format, false, 'y2h', new Map(), { enabled: false, map: new Map() });

  test('예문의 번호는 그대로, 나머지는 변환', () => {
    assert.equal(
      output('(1)  a. Chelswu-ka ka-ss-ta.\n     b. *Chelswu-lul ka-ss-ta.\n(2)  (i) Mina-ka ka-ss-ta.\n     (ii) Mina-ka ca-ss-ta.'),
      '(1)  a. 철수가 갔다.\n     b. *철수를 갔다.\n(2)  (i) 미나가 갔다.\n     (ii) 미나가 잤다.',
    );
    assert.equal(output("a. Mina-ka ka-ss-ta.\na'. Mina-ka ca-ss-ta.\nb. Mina-ka ca-n-ta."), "a. 미나가 갔다.\na'. 미나가 잤다.\nb. 미나가 잔다.");
  });

  test('전각 구두점으로 쓴 예문과 대화', () => {
    assert.equal(
      output('（1）　a．Chelswu-ka ka-ss-ta.\n　　　b．*Chelswu-lul ka-ss-ta.\n（2）A：eti ka-ni?\n　　B：a，cip-ey.\n　　A：kulay.'),
      '（1）　a．철수가 갔다.\n　　　b．*철수를 갔다.\n（2）A：어디 가니?\n　　B：아，집에.\n　　A：그래.',
    );
  });

  test('본문에서 가리키는 번호도 그대로, 낱말에 붙은 괄호는 변환', () => {
    assert.equal(
      output('(i) Mina-ka ka-ss-ta.\n(ii) Mina-ka ca-ss-ta.\n\n(i), (ii). -(i)na, (i)na, haksayng(i)'),
      '(i) 미나가 갔다.\n(ii) 미나가 잤다.\n\n(i), (ii). -(이)나, (이)나, 학생(이)',
    );
  });

  test('대화의 화자 표시는 그대로, 감탄사는 변환', () => {
    assert.equal(output('A: eti ka-ni?\nB: a. hakkyo-ey.\nA: e, kulay.'), 'A: 어디 가니?\nB: 아. 학교에.\nA: 어, 그래.');
  });

  test('LaTeX·Markdown·글로스 표·하이픈 표시에서도 같다', () => {
    const text = '(1) a. Mina-ka ka-ss-ta.\nb. Mina-ka ca-ss-ta.';
    assert.match(output(text, 'latex'), /\(1\) a\. 미나가 갔다\./);
    assert.match(output(text, 'markdown'), /\| \(1\) \| a\. \| 미나가 \| 갔다\. \|/);
    assert.equal(output(text, 'plain', { keepHyphens: true }), '(1) a. 미나-가 가-ㅆ-다.\nb. 미나-가 자-ㅆ-다.');
    const glosses = new Map([['b. Mina-ka ca-ss-ta.', ['', 'M-NOM', 'sleep-PST-DECL']]]);
    const table = buildGlossTable(text, optsFor(text), false, 'y2h', new Map(), { enabled: true, map: glosses });
    assert.match(table, /b\.\t미나가\t잤다\.\n\tM-NOM\tsleep-PST-DECL/);
    assert.match(table, /a\.\t미나가/);
  });
});
