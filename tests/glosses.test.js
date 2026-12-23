// 입력을 고쳤을 때 글로스와 번역 이어받기 (src/lib/glosses.ts, src/lib/app-state.ts SET_INPUT·SET_GLOSS·SET_TRANSLATION)
// 바뀌지 않은 단어의 글로스는 남고, 글자가 달라진 단어에는 붙지 않는다. 번역은 고치는 줄을 따라간다
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { appReducer, initAppState } from '../src/lib/app-state.ts';
import { splitLines } from '../src/lib/input-text.ts';
import { parseGlosses, parseTranslations } from '../src/lib/glosses.ts';

// 입력란 흉내 — 커서(|)를 두고 글자를 넣고 지운다
function editor(text, direction = 'h2y') {
  let state = { ...initAppState({ search: '', hash: '', linkApplied: false }), direction, input: text };
  let caret = text.length;
  const change = (value, at) => {
    state = appReducer(state, { type: 'SET_INPUT', value, caret: at });
    caret = at;
  };
  const ed = {
    get text() {
      return state.input;
    },
    get state() {
      return state;
    },
    dispatch(action) {
      state = appReducer(state, action);
      return ed;
    },
    // 줄 번호의 단어에 차례로 글로스를 넣는다
    gloss(row, ...glosses) {
      const lineKey = splitLines(state.input, direction)[row];
      glosses.forEach((value, tokenIndex) => ed.dispatch({ type: 'SET_GLOSS', lineKey, tokenIndex, value }));
      return ed;
    },
    translate(row, value) {
      return ed.dispatch({ type: 'SET_TRANSLATION', lineKey: splitLines(state.input, direction)[row], value });
    },
    // 커서를 낱말 앞(before) 또는 뒤(after)로
    before(word) {
      caret = state.input.indexOf(word);
      assert.ok(caret >= 0);
      return ed;
    },
    after(word) {
      ed.before(word);
      caret += word.length;
      return ed;
    },
    // 한 글자씩 입력
    type(s) {
      for (const ch of s) change(state.input.slice(0, caret) + ch + state.input.slice(caret), caret + 1);
      return ed;
    },
    backspace(n = 1) {
      for (let i = 0; i < n; i++) change(state.input.slice(0, caret - 1) + state.input.slice(caret), caret - 1);
      return ed;
    },
    // 커서부터 n글자를 골라 s로 바꾼다 (붙여넣기·잘라내기)
    replace(n, s) {
      change(state.input.slice(0, caret) + s + state.input.slice(caret + n), caret + s.length);
      return ed;
    },
    // 고치기 전의 글로 되돌린다 (실행 취소) — 커서는 되돌린 자리의 끝
    undoTo(text, at) {
      change(text, at);
      return ed;
    },
    glosses: () => splitLines(state.input, direction).map((line) => state.glosses.get(line) ?? null),
    translations: () => splitLines(state.input, direction).map((line) => state.translations.get(line) || ''),
  };
  return ed;
}
const LINE = '나는 밥을 먹었다';
const glossed = () => editor(LINE).gloss(0, '나-TOP', '밥-ACC', '먹-PST-DECL');

describe('바뀌지 않은 단어의 글로스가 남는다', () => {
  test('끝에 마침표를 찍는다', () => {
    assert.deepEqual(glossed().type('.').glosses(), [['나-TOP', '밥-ACC', '먹-PST-DECL']]);
  });

  test('단어를 앞·가운데·끝에 넣는다', () => {
    assert.deepEqual(glossed().before('나는').type('어제 ').glosses(), [['', '나-TOP', '밥-ACC', '먹-PST-DECL']]);
    assert.deepEqual(glossed().after('나는').type(' 어제').glosses(), [['나-TOP', '', '밥-ACC', '먹-PST-DECL']]);
    assert.deepEqual(glossed().type(' 정말').glosses(), [['나-TOP', '밥-ACC', '먹-PST-DECL', '']]);
  });

  test('다음 단어 바로 앞에서 쓰기 시작해도 — 띄어 쓸 때까지 한 단어로 붙어 있는 동안에도 잃지 않는다', () => {
    const ed = glossed().before('밥을').type('맛있는');
    assert.equal(ed.text, '나는 맛있는밥을 먹었다');
    assert.deepEqual(ed.glosses(), [['나-TOP', '', '먹-PST-DECL']]);
    assert.deepEqual(ed.type(' ').glosses(), [['나-TOP', '', '밥-ACC', '먹-PST-DECL']]);
  });

  test('앞 단어를 백스페이스로 지운다', () => {
    const ed = editor('나는 맛있는 밥을 먹었다').gloss(0, '나-TOP', '맛있-ADN', '밥-ACC', '먹-PST-DECL');
    assert.deepEqual(ed.before('밥을').backspace(4).glosses(), [['나-TOP', '밥-ACC', '먹-PST-DECL']]);
    assert.equal(ed.text, LINE);
  });

  test('줄을 나누고 합친다', () => {
    const ed = glossed().before('먹었다').backspace().type('\n');
    assert.deepEqual(ed.glosses(), [['나-TOP', '밥-ACC'], ['먹-PST-DECL']]);
    assert.deepEqual(ed.backspace().type(' ').glosses(), [['나-TOP', '밥-ACC', '먹-PST-DECL']]);
  });

  test('형태소 경계를 넣거나 뺀다 — 글자가 같으면 같은 단어', () => {
    const ed = editor('haksayngi wassta', 'y2h').gloss(0, 'student-NOM', 'come-PST-DECL');
    assert.deepEqual(ed.after('haksayng').type('-').glosses(), [['student-NOM', 'come-PST-DECL']]);
    assert.deepEqual(ed.backspace().glosses(), [['student-NOM', 'come-PST-DECL']]);
  });

  test('문장부호를 띄어 쓰거나 바꾼다', () => {
    const ed = editor('“나는 밥을 먹었다.”').gloss(0, '나-TOP', '밥-ACC', '먹-PST-DECL');
    ed.before('.').type(' ').after('“').type(' ');
    assert.equal(ed.text, '“ 나는 밥을 먹었다 .”');
    assert.deepEqual(ed.glosses(), [['', '나-TOP', '밥-ACC', '먹-PST-DECL', '']]);
    assert.deepEqual(ed.after('밥을').type(',').glosses(), [['', '나-TOP', '밥-ACC', '먹-PST-DECL', '']]);
  });

  test('다른 줄은 그대로, 새 줄을 붙여 넣어도 그대로', () => {
    const ed = editor(`${LINE}\n철수가 왔다`).gloss(0, 'a', 'b', 'c').gloss(1, 'd', 'e');
    ed.before('철수가').replace(0, '영희가 갔다\n');
    assert.deepEqual(ed.glosses(), [['a', 'b', 'c'], null, ['d', 'e']]);
    assert.deepEqual(ed.after('왔다').type('!').glosses(), [['a', 'b', 'c'], null, ['d', 'e']]);
  });

  test('Windows 줄바꿈(\\r\\n)으로 저장된 파일을 불러와 고친다', () => {
    const ed = editor([LINE, '너는 빵을 먹었다', '그는 떡을 먹었다'].join('\r\n'));
    for (const row of [0, 1, 2]) ed.gloss(row, `S${row}`, `O${row}`, `V${row}`);
    // 입력란이 돌려주는 값에는 \r이 없다
    const value = ed.text.replaceAll('\r\n', '\n');
    const caret = value.indexOf('빵을') + 2;
    ed.dispatch({ type: 'SET_INPUT', value: value.slice(0, caret) + '!' + value.slice(caret), caret: caret + 1 });
    assert.deepEqual(ed.glosses(), [0, 1, 2].map((row) => [`S${row}`, `O${row}`, `V${row}`]));
  });

  test('여러 곳을 번갈아 고친다', () => {
    const ed = glossed().before('밥을').type('찬').before('먹었다').type('다');
    assert.equal(ed.text, '나는 찬밥을 다먹었다');
    ed.after('찬').type(' ').after('다').type(' ');
    assert.equal(ed.text, '나는 찬 밥을 다 먹었다');
    assert.deepEqual(ed.glosses(), [['나-TOP', '', '밥-ACC', '', '먹-PST-DECL']]);
  });
});

describe('다른 단어에는 붙지 않는다', () => {
  test('글자를 고친 단어의 칸은 빈다', () => {
    const ed = glossed().backspace(3).type('마셨다');
    assert.equal(ed.text, '나는 밥을 마셨다');
    assert.deepEqual(ed.glosses(), [['나-TOP', '밥-ACC', '']]);
    assert.deepEqual(glossed().after('밥을').type('도').glosses(), [['나-TOP', '', '먹-PST-DECL']]);
  });

  test('같은 단어가 이어질 때 지운 쪽의 글로스가 남지 않는다', () => {
    const ed = editor('배를 타고 배를 먹었다').gloss(0, 'boat-ACC', 'ride-and', 'pear-ACC', 'eat-PST-DECL');
    assert.deepEqual(ed.before('배를').replace(6, '').glosses(), [['pear-ACC', 'eat-PST-DECL']]);
  });

  test('입력을 비우고 새로 쓰거나 파일을 불러오면 이어받지 않는다', () => {
    const ed = glossed().before('나는').replace(LINE.length, '');
    assert.deepEqual(ed.type('나는 간다').glosses(), [null]);
    const file = glossed().dispatch({ type: 'SET_INPUT', value: '나는 간다' });
    assert.deepEqual(file.glosses(), [null]);
  });

  test('고치던 중에 방향을 바꾸거나 기록·링크·파일을 열면, 그 글의 단어에 붙지 않는다', () => {
    const OTHER = '가나 다라마바사 아자'; // 6–8번째 글자 앞에서 단어를 나누면 '바사'가 '밥을'이 있던 자리에 온다
    const actions = {
      '방향 전환': { type: 'SET_DIRECTION', value: 'y2h' },
      기록: { type: 'RESTORE_HISTORY', item: { text: OTHER, opts: { sep: '', labial: true }, direction: 'h2y' } },
      링크: { type: 'APPLY_SHARE', share: { d: 'h2y', i: OTHER, l: true, s: '', se: false, il: true, f: 'plain', n: false, g: { x: ['x'] } } },
      파일: { type: 'SET_INPUT', value: OTHER },
    };
    for (const [name, action] of Object.entries(actions)) {
      const ed = glossed()
        .dispatch({ type: 'SET_DIRECTION', value: 'y2h' })
        .dispatch({ type: 'SET_INPUT', value: OTHER })
        .dispatch({ type: 'SET_DIRECTION', value: 'h2y' });
      ed.before('밥을').type('맛있는');
      assert.deepEqual(ed.state.detachedGlosses, [{ start: 6, end: 8, gloss: '밥-ACC' }]);
      ed.dispatch(action);
      assert.equal(ed.text, OTHER);
      ed.after('다라마').type(' ');
      assert.equal(ed.text, '가나 다라마 바사 아자');
      assert.equal(ed.state.glosses.get(ed.text), undefined, name);
    }
  });

  test('글로스를 쓰지 않으면 아무것도 만들지 않는다', () => {
    const ed = editor(LINE).type('.').before('밥을').type('찬 ');
    assert.equal(ed.state.glosses.size, 0);
  });
});

// 글로스의 키가 줄 텍스트라서 똑같은 줄은 글로스를 함께 쓴다
describe('고치다가 화면의 다른 줄과 똑같아져도', () => {
  const twins = () =>
    editor(`${LINE}\n나는 정말 밥을 먹었다`).gloss(0, '나-TOP', '밥-ACC', '먹-PST-DECL').gloss(1, '1SG-TOP', 'really');

  test('다른 줄의 글로스를 지우거나 바꾸지 않는다', () => {
    const ed = twins().before('정말').replace(3, '');
    assert.equal(ed.text, `${LINE}\n${LINE}`);
    assert.deepEqual(ed.glosses(), [
      ['나-TOP', '밥-ACC', '먹-PST-DECL'],
      ['나-TOP', '밥-ACC', '먹-PST-DECL'],
    ]);
  });

  test('비어 있던 칸은 채운다', () => {
    const ed = editor(`${LINE}\n나는 정말 밥을 먹었다`).gloss(0, '', '밥-ACC').gloss(1, '1SG-TOP', 'really', 'rice');
    ed.before('정말').replace(3, '');
    assert.deepEqual(ed.glosses()[0], ['1SG-TOP', '밥-ACC', '']);
  });

  test('다시 달라지면 제 글로스로 돌아온다', () => {
    const ed = twins().before('정말').replace(3, '').replace(0, '꼭 ');
    assert.equal(ed.text, `${LINE}\n나는 꼭 밥을 먹었다`);
    assert.deepEqual(ed.glosses(), [
      ['나-TOP', '밥-ACC', '먹-PST-DECL'],
      ['1SG-TOP', '', '밥-ACC', '먹-PST-DECL'],
    ]);
  });

  test('같은 동안 직접 고친 글로스가 예전 값보다 우선한다', () => {
    const ed = twins().before('정말').replace(3, '').gloss(1, 'I-TOP').replace(0, '꼭 ');
    assert.deepEqual(ed.glosses(), [
      ['I-TOP', '밥-ACC', '먹-PST-DECL'],
      ['I-TOP', '', '밥-ACC', '먹-PST-DECL'],
    ]);
  });

  test('한 줄을 똑같은 두 줄로 나눴다가 합친다', () => {
    const ed = editor('배를 배를').gloss(0, 'boat-ACC', 'pear-ACC').after('배를').replace(1, '\n');
    assert.deepEqual(ed.glosses(), [['boat-ACC'], ['boat-ACC']]);
    assert.deepEqual(ed.backspace().type(' ').glosses(), [['boat-ACC', 'pear-ACC']]);
  });
});

describe('되돌리기', () => {
  test('고친 단어를 원래대로 돌리면 글로스도 돌아온다', () => {
    assert.deepEqual(glossed().backspace(2).type('었다').glosses(), [['나-TOP', '밥-ACC', '먹-PST-DECL']]);
    assert.deepEqual(glossed().before('나는').replace(LINE.length, '').replace(0, LINE).glosses(), [
      ['나-TOP', '밥-ACC', '먹-PST-DECL'],
    ]);
  });

  test('예전에 쓴 줄로 돌아와도 그 뒤에 고치거나 지운 글로스가 우선한다', () => {
    const ed = glossed().type('.').gloss(0, '나-NOM', '');
    assert.deepEqual(ed.backspace().glosses(), [['나-NOM', '', '먹-PST-DECL']]);
  });
});

// 0 이상 n 미만의 난수 — 씨앗이 같으면 늘 같은 순서
function seeded(seed) {
  return (n) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
}

// 단어마다 다른 글로스를 붙이고 아무 데나 고친다. 글자마다 처음에 어느 단어의 글자였는지를 따라가며 확인
test('무작위 편집 — 온전한 단어는 글로스를 지키고, 글로스는 글자가 같은 단어에만 있다', () => {
  const random = seeded(20261222);
  const letters = (chars) => chars.filter((c) => /[\p{L}\p{N}]/u.test(c.ch));
  const PIECES = [' ', ' ', '\n', '.', '-', ',', 'a', 'k', 'kk', ' ka', 'na ', 'ka na', '\nka ', '? '];
  let intactChecks = 0;
  let detachedSeen = 0;

  for (let round = 0; round < 150; round++) {
    // 처음 글: 두세 줄, 단어는 모두 다르다
    const words = Array.from({ length: 4 + random(6) }, (_, i) => `w${round}x${i}`.slice(0, 7));
    const text = words.map((w, i) => w + (i === words.length - 1 ? '' : random(4) ? ' ' : '\n')).join('');
    let chars = [...text].map((ch) => ({ ch, word: null }));
    let state = { ...initAppState({ search: '', hash: '', linkApplied: false }), input: text };
    const current = new Map(); // 단어 → 지금 글로스
    const owner = new Map(); // 글로스 → 그 글로스를 단 단어의 글자
    let at = 0;
    for (const w of words) {
      at = text.indexOf(w, at);
      [...w].forEach((_, i) => (chars[at + i].word = w));
      at += w.length;
    }
    const setGloss = (w, value) => {
      for (const lineKey of splitLines(state.input, 'h2y')) {
        const tokenIndex = lineKey.split(/\s+/).findIndex((t) => t.replace(/[^\p{L}\p{N}]/gu, '') === w);
        if (tokenIndex < 0) continue;
        state = appReducer(state, { type: 'SET_GLOSS', lineKey, tokenIndex, value });
        current.set(w, value);
        if (value) owner.set(value, w);
        return;
      }
    };
    words.forEach((w) => setGloss(w, `G-${w}`));

    for (let step = 0; step < 40; step++) {
      const p = random(chars.length + 1);
      const cut = random(3) ? 0 : 1 + random(4);
      const put = cut && random(3) ? '' : PIECES[random(PIECES.length)];
      chars = [...chars.slice(0, p), ...[...put].map((ch) => ({ ch, word: null })), ...chars.slice(p + cut)];
      state = appReducer(state, { type: 'SET_INPUT', value: chars.map((c) => c.ch).join(''), caret: p + put.length });
      if (state.detachedGlosses.length) detachedSeen++;

      // 화면의 단어 ↔ 글자의 출처
      const tokens = [];
      let token = [];
      for (const c of [...chars, { ch: ' ' }]) {
        if (!/\s/.test(c.ch)) token.push(c);
        else if (token.length) {
          tokens.push(token);
          token = [];
        }
      }
      const shown = splitLines(state.input, 'h2y').flatMap((line) => {
        const row = state.glosses.get(line) ?? [];
        return line.split(/\s+/).map((_, i) => row[i] ?? '');
      });
      assert.equal(shown.length, tokens.length);
      const intact = [];
      tokens.forEach((t, i) => {
        const own = letters(t);
        const word = own[0]?.word;
        const spelled = own.map((c) => c.ch).join('');
        if (word && spelled === word && own.every((c) => c.word === word)) {
          intact.push(word);
          intactChecks++;
          assert.equal(shown[i], current.get(word), `${JSON.stringify(state.input)}: ${word}`);
        } else if (shown[i]) {
          assert.equal(spelled, owner.get(shown[i]), `${JSON.stringify(state.input)}: ${shown[i]}`);
        }
      });
      // 가끔 글로스를 고치거나 지운다
      if (intact.length && random(5) === 0) setGloss(intact[random(intact.length)], random(3) ? `G${round}-${step}` : '');
    }
  }
  assert.ok(intactChecks > 5000 && detachedSeen > 500, `${intactChecks}, ${detachedSeen}`);
});

// 단어가 몇 개뿐이라 똑같은 줄이 자주 생긴다. 고친 자리에서 떨어진 줄은 글로스가 달라지지 않아야 한다
test('무작위 편집 — 고치지 않은 줄의 글로스는 그대로다', () => {
  const random = seeded(4162);
  const WORDS = ['가', '나', '가나'];
  const line = () => Array.from({ length: 1 + random(2) }, () => WORDS[random(WORDS.length)]).join(' ');
  let collisions = 0;

  for (let round = 0; round < 200; round++) {
    const ed = editor(Array.from({ length: 5 }, line).join('\n'));
    for (let step = 0; step < 40; step++) {
      const rows = ed.text.split('\n');
      const row = random(rows.length);
      if (random(3) === 0 && rows[row].trim()) {
        const lineKey = rows[row].trim();
        const tokenIndex = random(lineKey.split(/\s+/).length);
        ed.dispatch({ type: 'SET_GLOSS', lineKey, tokenIndex, value: random(4) ? `G${round}-${step}` : '' });
        continue;
      }
      // 한 줄 안에서만 고친다 — 나머지 줄은 화면에서 달라질 이유가 없다
      const shown = (text) => text.split('\n').map((l) => (l.trim() ? (ed.state.glosses.get(l.trim()) ?? []) : []));
      const before = shown(ed.text);
      const start = rows.slice(0, row).reduce((n, l) => n + l.length + 1, 0);
      const p = random(rows[row].length + 1);
      const cut = Math.min(random(3), rows[row].length - p);
      const put = ['', '', ' ', '가', '나', ' 가', '.'][random(7)];
      const value = ed.text.slice(0, start + p) + put + ed.text.slice(start + p + cut);
      ed.dispatch({ type: 'SET_INPUT', value, caret: start + p + put.length });
      const after = shown(ed.text);
      const now = value.split('\n');
      if (now[row].trim() && now.some((l, i) => i !== row && l.trim() === now[row].trim())) collisions++;
      before.forEach((glosses, i) => {
        if (i === row) return;
        // 똑같아진 줄이 빈칸을 채울 수는 있다
        glosses.forEach((g, j) => g && assert.equal(after[i][j], g, `${JSON.stringify(ed.text)} ${i}:${j}`));
      });
    }
  }
  assert.ok(collisions > 300, String(collisions));
});

// 고칠 때마다 줄 텍스트가 하나씩 늘어난다. 그 줄만 남아야지 입력 전체가 남으면 안 된다
test('긴 글에서 글로스가 붙은 줄을 오래 고쳐도 메모리가 크게 늘지 않는다', () => {
  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc');
  const heapMB = () => {
    gc();
    return process.memoryUsage().heapUsed / 2 ** 20;
  };
  const typed = 300;
  const ed = editor(`${LINE}\n${'그는 떡을 먹었다\n'.repeat(3000)}`).gloss(0, 'a', 'b', 'c');
  const inputMB = (ed.text.length * 2) / 2 ** 20;
  ed.after('나는');
  const before = heapMB();
  ed.type(' 정말'.repeat(typed / 3));
  const grown = heapMB() - before;
  assert.equal(ed.state.glosses.size, typed + 1);
  assert.ok(grown < (inputMB * typed) / 5, `${grown.toFixed(1)}MB (입력 ${inputMB.toFixed(2)}MB)`);
});

test('외부 값 읽기 — 배열이 아닌 항목은 버리고, 빈 칸은 빈 문자열로. 번역은 문자열만', () => {
  assert.deepEqual(parseGlosses({ 가: ['a', null, 3], 나: 'x', 다: { 0: 'a' } }), { 가: ['a', '', '3'] });
  assert.deepEqual(parseTranslations({ 가: 'a', 나: ['x'], 다: null, 라: 3 }), { 가: 'a' });
  for (const bad of [null, undefined, 5, 'x', ['a']]) {
    assert.deepEqual(parseGlosses(bad), {});
    assert.deepEqual(parseTranslations(bad), {});
  }
});

// ===== 번역 =====
describe('번역은 고치는 줄을 따라간다', () => {
  const TWO = '철수가 책을 읽었다\n영희가 왔다';
  const two = () => editor(TWO).translate(0, 'A').translate(1, 'B');

  test('단어를 고치거나 넣거나 지워도 남고, 다른 줄은 그대로', () => {
    const ed = two().after('책을').backspace(2).type('신문을');
    assert.equal(ed.text, '철수가 신문을 읽었다\n영희가 왔다');
    assert.deepEqual(ed.translations(), ['A', 'B']);
    assert.deepEqual(ed.before('철수가').type('어제 ').after('읽었다').type('고 했다.').translations(), ['A', 'B']);
    assert.deepEqual(ed.after('왔다').type('!').before('영희가').replace(4, '').translations(), ['A', 'B']);
  });

  test('줄을 위아래로 옮기거나 사이에 새 줄을 넣는다', () => {
    const ed = two().before('영희가').replace(0, '새 줄\n');
    assert.deepEqual(ed.translations(), ['A', '', 'B']);
    // 첫 줄을 잘라 내어 맨 끝에 붙인다
    ed.before('철수가').replace('철수가 책을 읽었다\n'.length, '').after('왔다').replace(0, '\n철수가 책을 읽었다');
    assert.equal(ed.text, '새 줄\n영희가 왔다\n철수가 책을 읽었다');
    assert.deepEqual(ed.translations(), ['', 'B', 'A']);
  });

  test('줄을 나누면 글자가 많은 쪽에 남고, 합치면 잇는다', () => {
    assert.deepEqual(two().before('책을').type('\n').translations(), ['', 'A', 'B']); // 철수가 / 책을 읽었다
    assert.deepEqual(two().before('읽었다').type('\n').translations(), ['A', '', 'B']); // 철수가 책을 / 읽었다
    const ed = two().before('영희가').backspace().type(' ');
    assert.deepEqual(ed.translations(), ['A B']);
    assert.deepEqual(ed.backspace().type('\n').translations(), ['A', 'B']); // 그 자리에서 다시 나누면 각각으로
  });

  test('다른 문장으로 바꾸면 빈칸 — 골라서 붙여 넣거나, 골라서 새로 치거나, 비우고 새로 쓴다', () => {
    const line = '철수가 책을 읽었다';
    assert.deepEqual(two().before(line).replace(line.length, '비가 많이 온다').translations(), ['', 'B']);
    assert.deepEqual(two().before(line).replace(line.length, '비').type('가 온다').translations(), ['', 'B']);
    assert.deepEqual(two().after(line).backspace(line.length).type('비가 온다').translations(), ['', 'B']);
  });

  test('되돌리면 돌아온다 — 지운 줄, 절반 넘게 바꾼 줄, 여러 줄에 걸쳐 지운 것, 그 앞에 고친 것까지', () => {
    const THREE = '철수가 책을 읽었다\n번역이 없는 줄\n영희가 왔다';
    const three = () => editor(THREE).translate(0, 'A').translate(2, 'B');
    const cut = (from, to) => [THREE.indexOf(from), THREE.indexOf(to) - THREE.indexOf(from)];
    for (const [at, n, s] of [
      [...cut('철수가', '번역이'), ''],
      [...cut('철수가', '었다'), '비가 왔다. 바람도 불'],
      [...cut('책을', '\n번역이'), '긴 글을 붙여 넣는다'],
      [...cut('줄', '왔다'), ''],
      [...cut('을 읽', '가 왔다'), ''],
      [...cut('이 없', '희가'), '\n줄\n'],
    ]) {
      const ed = three();
      ed.after('철수가').type('도'); // 먼저 고친 것
      const edited = ed.text;
      const shift = at > 0 ? 1 : 0;
      ed.undoTo(edited.slice(0, at + shift) + s + edited.slice(at + shift + n), at + shift + s.length);
      ed.undoTo(edited, at + shift + n);
      assert.deepEqual(ed.translations(), ['A', '', 'B'], JSON.stringify([at, n, s]));
      ed.after('철수가도').backspace();
      assert.equal(ed.text, THREE);
      assert.deepEqual(ed.translations(), ['A', '', 'B'], JSON.stringify([at, n, s]));
    }
  });

  test('지운 번역은 예전 글로 돌아와도 되살아나지 않는다', () => {
    const ed = two().after('왔다').type('!').translate(1, '');
    assert.deepEqual(ed.backspace().translations(), ['A', '']);
  });

  test('파일을 불러오면 이어받지 않는다', () => {
    const ed = two().dispatch({ type: 'SET_INPUT', value: '철수가 책을 읽었다.' });
    assert.deepEqual(ed.translations(), ['']);
  });
});

// 번역의 키도 줄 텍스트다
describe('똑같은 줄의 번역', () => {
  const LONG = '철수가 책을 읽었다고 했다';
  const SHORT = '철수가 책을 읽었다';

  test('있는 문장으로 시작하는 긴 문장을 아래에 써도 윗줄의 번역이 옮아 오지 않고, 윗줄도 그대로', () => {
    const ed = editor(SHORT).translate(0, 'A').type('\n').type(SHORT);
    assert.deepEqual(ed.translations(), ['A', 'A']); // 똑같은 동안은 함께 보인다
    assert.deepEqual(ed.type('고 했다').translations(), ['A', '']);
    assert.deepEqual(ed.translate(1, 'B').backspace(4).translations(), ['A', 'A']);
    assert.deepEqual(ed.type('는 말').translations(), ['A', 'B']);
  });

  test('번역이 없는 줄과 똑같아지면 번역이 보이고, 다시 달라지면 그 줄에 남지 않는다', () => {
    const ed = editor(`${SHORT}\n${LONG}`).translate(1, 'B').after(LONG).backspace(4);
    assert.equal(ed.text, `${SHORT}\n${SHORT}`);
    assert.deepEqual(ed.translations(), ['B', 'B']);
    assert.deepEqual(ed.type('면서').translations(), ['', 'B']);
  });

  test('줄을 복사해 고치면 빈칸 — 원래 줄은 그대로', () => {
    const ed = editor(SHORT).translate(0, 'A').replace(0, `\n${SHORT}`);
    assert.deepEqual(ed.backspace(3).type('샀다').translations(), ['A', '']);
  });

  test('똑같은 동안 직접 고치면 두 줄 모두의 번역이다', () => {
    const ed = editor(`${SHORT}\n${LONG}`).translate(0, 'A').translate(1, 'B').after(LONG).backspace(4);
    ed.translate(1, 'C');
    assert.deepEqual(ed.type('면서').translations(), ['C', 'C']);
  });

  test('잘라 둔 문장의 번역은, 그 문장으로 시작하는 문장을 쳐도 남아 있다', () => {
    const ed = editor(SHORT).translate(0, 'A').before(SHORT).replace(SHORT.length, '').type(LONG);
    assert.deepEqual(ed.translations(), ['']);
    assert.deepEqual(ed.replace(0, `\n${SHORT}`).translations(), ['', 'A']);
  });
});

// 고칠 때마다 줄 텍스트가 달라진다. 거쳐 간 글마다 번역이 남으면 메모리도 늘고, 나중에 그 글을 쳤을 때 엉뚱한 번역이 나온다
test('줄을 오래 고쳐도 번역은 하나다', () => {
  const ed = editor(LINE).translate(0, 'A').type(' 정말'.repeat(50)).backspace(150);
  assert.equal(ed.text, LINE);
  assert.deepEqual([...ed.state.translations], [[LINE, 'A']]);
});

test('무작위 편집 — 한 줄 안에서 고치면 번역이 그대로고, 모두 되돌리면 단계마다 처음과 같다', () => {
  const random = seeded(20261223);
  const PUT = [' ', '\n', '\n', '.', 'a', '가', ' 나', '\n가 ', 'x\ny', '새 문장을 붙여 넣는다'];
  let kept = 0;
  let undone = 0;
  for (let round = 0; round < 300; round++) {
    // 줄마다 다른 글자
    const word = () => 'abcdefghijklmnopqrstuvwxyz'[random(26)] + '가나다라마바사아자차카타파하'[random(14)] + random(100);
    const rows = Array.from({ length: 2 + random(3) }, () => Array.from({ length: 3 + random(4) }, word).join(' '));
    const ed = editor(rows.join('\n'));
    rows.forEach((_, i) => random(4) && ed.translate(i, `T${i}`));
    const past = [];
    for (let step = 1 + random(8); step > 0; step--) {
      const { text } = ed;
      const p = random(text.length + 1);
      const cut = Math.min(random(2) ? 0 : 1 + random(random(3) ? 4 : 40), text.length - p);
      const put = cut && random(2) ? '' : PUT[random(PUT.length)];
      const before = ed.translations();
      past.push({ text, at: p + cut, translations: before });
      ed.undoTo(text.slice(0, p) + put + text.slice(p + cut), p + put.length);
      const row = text.slice(text.lastIndexOf('\n', p - 1) + 1).split('\n')[0];
      if (!text.slice(p, p + cut).includes('\n') && !put.includes('\n') && row.trim() && cut * 3 < row.length) {
        assert.deepEqual(ed.translations(), before, `${JSON.stringify(text)} ${p} ${cut} ${JSON.stringify(put)}`);
        kept++;
      }
    }
    for (const { text, at, translations } of past.reverse()) {
      ed.undoTo(text, at);
      assert.deepEqual(ed.translations(), translations, JSON.stringify(text));
      undone++;
    }
  }
  assert.ok(kept > 400 && undone > 1000, `${kept}, ${undone}`);
});
