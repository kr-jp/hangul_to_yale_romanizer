import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  attachGlosses, exampleHasGloss, hasAnnotations,
  formatGlossedOutput, formatSingleGlossedExample, quoteTranslation,
} from '../src/lib/gloss-format.js';
import { formatOutput, formatSingleExample } from '../src/converter/format.js';

const FORMATS = ['plain', 'gloss', 'latex', 'markdown'];

// 글로스 없는 예문 (format.test.js의 sample과 동일 구조)
const single = [
  { tokens: ['한국어를', '공부', '한다'], romas: ['hankwukelul', 'kongpu', 'hanta'] },
];
const multi = [
  { tokens: ['한국어를', '공부', '한다'], romas: ['hankwukelul', 'kongpu', 'hanta'] },
  { tokens: ['안녕하세요'], romas: ['annyenghaseyyo'] },
];

// 글로스 있는 예문
const glossed = [
  { tokens: ['한국어를', '공부', '한다'], romas: ['hankwukelul', 'kongpu', 'hanta'], gloss: ['Korean-ACC', 'study', 'do-DECL'] },
  { tokens: ['안녕하세요'], romas: ['annyenghaseyyo'], gloss: ['hello'] },
];
// 부분 글로스 (가운데 어절만 빈 셀)
const partial = [
  { tokens: ['한국어를', '공부', '한다'], romas: ['hankwukelul', 'kongpu', 'hanta'], gloss: ['Korean-ACC', '', 'do-DECL'] },
];
// 혼재: 첫 예문만 글로스, 둘째는 글로스 없음
const mixed = [
  glossed[0],
  { tokens: ['안녕하세요'], romas: ['annyenghaseyyo'] },
];

describe('위임 바이트 동일성 — 글로스 부재 시 formatOutput과 === (절대 조건)', () => {
  for (const format of FORMATS) {
    for (const numbered of [false, true]) {
      for (const [label, examples] of [['단일', single], ['복수', multi]]) {
        test(`${format} / numbered=${numbered} / ${label} 예문`, () => {
          assert.strictEqual(
            formatGlossedOutput(examples, format, { numbered }),
            formatOutput(examples, format, { numbered }),
          );
        });
      }
    }
  }
});

describe('위임 바이트 동일성 — 전부 공백 글로스는 부재와 동일 취급', () => {
  const blankGlossed = [
    { tokens: ['한국어를', '공부', '한다'], romas: ['hankwukelul', 'kongpu', 'hanta'], gloss: ['', ' ', ''] },
    { tokens: ['안녕하세요'], romas: ['annyenghaseyyo'], gloss: [''] },
  ];
  for (const format of FORMATS) {
    for (const numbered of [false, true]) {
      test(`${format} / numbered=${numbered}`, () => {
        assert.strictEqual(
          formatGlossedOutput(blankGlossed, format, { numbered }),
          formatOutput(multi, format, { numbered }),
        );
      });
    }
  }
});

describe('formatSingleGlossedExample — 글로스 부재/전부 공백 시 formatSingleExample과 ===', () => {
  const tokens = ['한국어를', '공부'];
  const romas = ['hankwukelul', 'kongpu'];
  for (const format of FORMATS) {
    for (const numbered of [false, true]) {
      for (const [label, gloss] of [['undefined', undefined], ['전부 공백', ['', ' ']]]) {
        test(`${format} / numbered=${numbered} / gloss=${label}`, () => {
          assert.strictEqual(
            formatSingleGlossedExample(tokens, romas, gloss, format, { numbered, exampleIndex: 1 }),
            formatSingleExample(tokens, romas, format, { numbered, exampleIndex: 1 }),
          );
        });
      }
    }
  }
});

describe('formatGlossedOutput — gloss (TSV) 3행', () => {
  test('번호 OFF: 글로스 예문은 3행, 예문 사이 빈 줄', () => {
    assert.equal(formatGlossedOutput(glossed, 'gloss'),
      '한국어를\t공부\t한다\n' +
      'hankwukelul\tkongpu\thanta\n' +
      'Korean-ACC\tstudy\tdo-DECL\n' +
      '\n' +
      '안녕하세요\n' +
      'annyenghaseyyo\n' +
      'hello'
    );
  });

  test('번호 ON: (1) 첫 컬럼, 2·3행은 빈 탭으로 정렬', () => {
    assert.equal(formatGlossedOutput(glossed, 'gloss', { numbered: true }),
      '(1)\t한국어를\t공부\t한다\n' +
      '\thankwukelul\tkongpu\thanta\n' +
      '\tKorean-ACC\tstudy\tdo-DECL\n' +
      '\n' +
      '(2)\t안녕하세요\n' +
      '\tannyenghaseyyo\n' +
      '\thello'
    );
  });

  test('부분 글로스: 빈 셀의 탭 자리 보존', () => {
    assert.equal(formatGlossedOutput(partial, 'gloss'),
      '한국어를\t공부\t한다\n' +
      'hankwukelul\tkongpu\thanta\n' +
      'Korean-ACC\t\tdo-DECL'
    );
  });

  test('혼재: 글로스 없는 예문은 그 예문만 기존 2행', () => {
    assert.equal(formatGlossedOutput(mixed, 'gloss'),
      '한국어를\t공부\t한다\n' +
      'hankwukelul\tkongpu\thanta\n' +
      'Korean-ACC\tstudy\tdo-DECL\n' +
      '\n' +
      '안녕하세요\n' +
      'annyenghaseyyo'
    );
  });
});

describe('formatGlossedOutput — LaTeX (gb4e)', () => {
  test('글로스 예문은 \\glll + 6칸 들여쓰기 3행', () => {
    assert.equal(formatGlossedOutput(glossed, 'latex'),
      '\\begin{exe}\n' +
      '\\ex\n' +
      '\\glll 한국어를 공부 한다 \\\\\n' +
      '      hankwukelul kongpu hanta \\\\\n' +
      '      Korean-ACC study do-DECL \\\\\n' +
      "\\trans `'\n" +
      '\\ex\n' +
      '\\glll 안녕하세요 \\\\\n' +
      '      annyenghaseyyo \\\\\n' +
      '      hello \\\\\n' +
      "\\trans `'\n" +
      '\\end{exe}'
    );
  });

  test('부분 글로스: 빈 셀은 {} (열 정렬 보존)', () => {
    assert.equal(formatGlossedOutput(partial, 'latex'),
      '\\begin{exe}\n' +
      '\\ex\n' +
      '\\glll 한국어를 공부 한다 \\\\\n' +
      '      hankwukelul kongpu hanta \\\\\n' +
      '      Korean-ACC {} do-DECL \\\\\n' +
      "\\trans `'\n" +
      '\\end{exe}'
    );
  });

  test('다단어 글로스 셀은 {...}로 감싸 \\glll 청크 수 보존 (2026-06-12 수정)', () => {
    const multiWord = [
      { tokens: ['한국어를', '했다'], romas: ['hankwukelul', 'hayssta'], gloss: ['Korean-ACC', 'do PST'] },
    ];
    assert.equal(formatGlossedOutput(multiWord, 'latex'),
      '\\begin{exe}\n' +
      '\\ex\n' +
      '\\glll 한국어를 했다 \\\\\n' +
      '      hankwukelul hayssta \\\\\n' +
      '      Korean-ACC {do PST} \\\\\n' +
      "\\trans `'\n" +
      '\\end{exe}'
    );
  });

  test('혼재: \\glll/\\gll 공존, 글로스 없는 예문은 기존 \\gll + 5칸', () => {
    assert.equal(formatGlossedOutput(mixed, 'latex'),
      '\\begin{exe}\n' +
      '\\ex\n' +
      '\\glll 한국어를 공부 한다 \\\\\n' +
      '      hankwukelul kongpu hanta \\\\\n' +
      '      Korean-ACC study do-DECL \\\\\n' +
      "\\trans `'\n" +
      '\\ex\n' +
      '\\gll 안녕하세요 \\\\\n' +
      '     annyenghaseyyo \\\\\n' +
      "\\trans `'\n" +
      '\\end{exe}'
    );
  });

  test('numbered 무시 (gb4e 자체 번호 — 현행 LaTeX과 동일)', () => {
    assert.equal(
      formatGlossedOutput(glossed, 'latex', { numbered: true }),
      formatGlossedOutput(glossed, 'latex')
    );
  });
});

describe('formatGlossedOutput — Markdown 표 4행째', () => {
  test('글로스 예문의 표에 4행째 글로스 행', () => {
    assert.equal(formatGlossedOutput(glossed, 'markdown'),
      '| 한국어를 | 공부 | 한다 |\n' +
      '|---|---|---|\n' +
      '| hankwukelul | kongpu | hanta |\n' +
      '| Korean-ACC | study | do-DECL |\n' +
      '\n' +
      '| 안녕하세요 |\n' +
      '|---|\n' +
      '| annyenghaseyyo |\n' +
      '| hello |'
    );
  });

  test('부분 글로스: 빈 셀 파이프 보존 (|  |)', () => {
    assert.equal(formatGlossedOutput(partial, 'markdown'),
      '| 한국어를 | 공부 | 한다 |\n' +
      '|---|---|---|\n' +
      '| hankwukelul | kongpu | hanta |\n' +
      '| Korean-ACC |  | do-DECL |'
    );
  });

  test('혼재: 글로스 없는 예문은 기존 3행 표', () => {
    assert.equal(formatGlossedOutput(mixed, 'markdown'),
      '| 한국어를 | 공부 | 한다 |\n' +
      '|---|---|---|\n' +
      '| hankwukelul | kongpu | hanta |\n' +
      '| Korean-ACC | study | do-DECL |\n' +
      '\n' +
      '| 안녕하세요 |\n' +
      '|---|\n' +
      '| annyenghaseyyo |'
    );
  });

  test('번호 ON: (1)(2)... 표 위에 표시', () => {
    const out = formatGlossedOutput(glossed, 'markdown', { numbered: true });
    assert.match(out, /^\(1\)\n\| 한국어를/);
    assert.match(out, /\(2\)\n\| 안녕하세요/);
  });
});

describe('formatGlossedOutput — Plain 3행 블록', () => {
  test('예문당 3행 블록 (원문/로마자/글로스), 블록 사이 빈 줄 1개', () => {
    assert.equal(formatGlossedOutput(glossed, 'plain'),
      '한국어를 공부 한다\n' +
      'hankwukelul kongpu hanta\n' +
      'Korean-ACC study do-DECL\n' +
      '\n' +
      '안녕하세요\n' +
      'annyenghaseyyo\n' +
      'hello'
    );
  });

  test('numbered 접두는 블록 첫 행(원문 행) 선두', () => {
    assert.equal(formatGlossedOutput(glossed, 'plain', { numbered: true }),
      '(1) 한국어를 공부 한다\n' +
      'hankwukelul kongpu hanta\n' +
      'Korean-ACC study do-DECL\n' +
      '\n' +
      '(2) 안녕하세요\n' +
      'annyenghaseyyo\n' +
      'hello'
    );
  });

  test('numbered + 혼재: 글로스 없는 블록도 번호는 첫 행 (블록 구조 통일)', () => {
    assert.equal(formatGlossedOutput(mixed, 'plain', { numbered: true }),
      '(1) 한국어를 공부 한다\n' +
      'hankwukelul kongpu hanta\n' +
      'Korean-ACC study do-DECL\n' +
      '\n' +
      '(2) 안녕하세요\n' +
      'annyenghaseyyo'
    );
  });

  test('혼재: 글로스 없는 예문도 같은 블록 구조 (원문+로마자 2행)', () => {
    assert.equal(formatGlossedOutput(mixed, 'plain'),
      '한국어를 공부 한다\n' +
      'hankwukelul kongpu hanta\n' +
      'Korean-ACC study do-DECL\n' +
      '\n' +
      '안녕하세요\n' +
      'annyenghaseyyo'
    );
  });

  test('부분 글로스: 빈 셀은 이중 공백 (plain은 비정렬 형식)', () => {
    assert.equal(formatGlossedOutput(partial, 'plain'),
      '한국어를 공부 한다\n' +
      'hankwukelul kongpu hanta\n' +
      'Korean-ACC  do-DECL'
    );
  });

  test('알 수 없는 형식은 plain 글로스 블록으로 폴백 (formatOutput 선례)', () => {
    assert.equal(
      formatGlossedOutput(partial, 'unknown'),
      formatGlossedOutput(partial, 'plain')
    );
  });
});

describe('formatGlossedOutput — 엣지: 빈 examples', () => {
  for (const format of FORMATS) {
    test(`${format}: 빈 배열 → ''`, () => {
      assert.strictEqual(formatGlossedOutput([], format), '');
      assert.strictEqual(formatGlossedOutput([], format, { numbered: true }), '');
    });
  }
});

describe('attachGlosses', () => {
  const examples = [
    { tokens: ['한국어를', '공부', '한다'], romas: ['hankwukelul', 'kongpu', 'hanta'] },
    { tokens: ['안녕하세요'], romas: ['annyenghaseyyo'] },
  ];
  const lines = ['한국어를 공부 한다', '안녕하세요'];

  test('키 일치 줄만 부착, 미일치 줄은 무부착', () => {
    const map = new Map([['한국어를 공부 한다', ['Korean-ACC', 'study', 'do-DECL']]]);
    const out = attachGlosses(examples, lines, map);
    assert.deepEqual(out[0].gloss, ['Korean-ACC', 'study', 'do-DECL']);
    assert.equal(out[1].gloss, undefined);
  });

  test('토큰 수보다 짧으면 빈 셀로 패딩', () => {
    const map = new Map([['한국어를 공부 한다', ['Korean-ACC']]]);
    const out = attachGlosses(examples, lines, map);
    assert.deepEqual(out[0].gloss, ['Korean-ACC', '', '']);
  });

  test('토큰 수보다 길면 절단', () => {
    const map = new Map([['안녕하세요', ['hello', 'extra', 'extra2']]]);
    const out = attachGlosses(examples, lines, map);
    assert.deepEqual(out[1].gloss, ['hello']);
  });

  test('동일 텍스트 줄 2개는 글로스 공유', () => {
    const dup = [
      { tokens: ['안녕하세요'], romas: ['annyenghaseyyo'] },
      { tokens: ['안녕하세요'], romas: ['annyenghaseyyo'] },
    ];
    const map = new Map([['안녕하세요', ['hello']]]);
    const out = attachGlosses(dup, ['안녕하세요', '안녕하세요'], map);
    assert.deepEqual(out[0].gloss, ['hello']);
    assert.deepEqual(out[1].gloss, ['hello']);
  });

  test('키 전부 미스매치면 어느 예문에도 무부착 → hasAnnotations false', () => {
    const map = new Map([['수정된 다른 줄', ['x']]]);
    const out = attachGlosses(examples, lines, map);
    assert.equal(hasAnnotations(out), false);
  });

  test('lines가 examples보다 짧아도 (어절/줄 수 불일치) 초과분은 무부착', () => {
    const map = new Map([['한국어를 공부 한다', ['Korean-ACC', 'study', 'do-DECL']]]);
    const out = attachGlosses(examples, ['한국어를 공부 한다'], map);
    assert.deepEqual(out[0].gloss, ['Korean-ACC', 'study', 'do-DECL']);
    assert.equal(out[1].gloss, undefined);
  });

  test('원본 examples를 변형하지 않음 (새 객체 반환)', () => {
    const map = new Map([['한국어를 공부 한다', ['Korean-ACC', 'study', 'do-DECL']]]);
    attachGlosses(examples, lines, map);
    assert.equal(examples[0].gloss, undefined);
  });

  test('빈 Map이면 전부 무부착', () => {
    const out = attachGlosses(examples, lines, new Map());
    assert.equal(hasAnnotations(out), false);
  });

  test('번역도 줄 텍스트로 부착 — 글로스가 없는 줄에도', () => {
    const out = attachGlosses(examples, lines, new Map(), new Map([['안녕하세요', 'Hello.'], ['다른 줄', 'x']]));
    assert.deepEqual(out, [examples[0], { ...examples[1], translation: 'Hello.' }]);
  });
});

describe('exampleHasGloss / hasAnnotations', () => {
  test('gloss 미부착 → false', () => {
    assert.equal(exampleHasGloss({ tokens: ['a'], romas: ['a'] }), false);
  });

  test('전부 공백(빈 문자열·공백 문자) → false', () => {
    assert.equal(exampleHasGloss({ tokens: ['a', 'b'], romas: ['a', 'b'], gloss: ['', '  '] }), false);
  });

  test('한 셀이라도 내용이 있으면 true', () => {
    assert.equal(exampleHasGloss({ tokens: ['a', 'b'], romas: ['a', 'b'], gloss: ['', 'NOM'] }), true);
  });

  test('hasAnnotations: 빈 배열 → false, 혼재 → true, 번역만 있어도 true (공백뿐이면 없는 것)', () => {
    assert.equal(hasAnnotations([]), false);
    assert.equal(hasAnnotations(mixed), true);
    assert.equal(hasAnnotations(multi), false);
    assert.equal(hasAnnotations([{ ...multi[1], translation: 'Hello.' }]), true);
    assert.equal(hasAnnotations([{ ...multi[1], translation: '  ' }]), false);
  });
});

describe('formatSingleGlossedExample — 글로스 존재 시', () => {
  const tokens = ['한국어'];
  const romas = ['hankwuke'];
  const gloss = ['Korean'];

  test('plain: 3행', () => {
    assert.equal(
      formatSingleGlossedExample(tokens, romas, gloss, 'plain'),
      '한국어\nhankwuke\nKorean'
    );
  });

  test('plain with number: numbered 접두는 블록 첫 행(원문 행) — 카드 복사도 동일', () => {
    assert.equal(
      formatSingleGlossedExample(tokens, romas, gloss, 'plain', { numbered: true, exampleIndex: 1 }),
      '(2) 한국어\nhankwuke\nKorean'
    );
  });

  test('gloss with number: exampleIndex 반영 + 빈 탭 정렬 3행', () => {
    assert.equal(
      formatSingleGlossedExample(tokens, romas, gloss, 'gloss', { numbered: true, exampleIndex: 2 }),
      '(3)\t한국어\n\thankwuke\n\tKorean'
    );
  });

  test('gloss without number: 부분 글로스의 탭 자리 보존', () => {
    assert.equal(
      formatSingleGlossedExample(['한국어를', '공부'], ['hankwukelul', 'kongpu'], ['Korean-ACC', ''], 'gloss'),
      '한국어를\t공부\nhankwukelul\tkongpu\nKorean-ACC\t'
    );
  });

  test('latex: \\begin{exe} 환경 + \\glll + 빈 셀 {}', () => {
    assert.equal(
      formatSingleGlossedExample(['한국어를', '공부'], ['hankwukelul', 'kongpu'], ['Korean-ACC', ''], 'latex'),
      '\\begin{exe}\n' +
      '\\ex\n' +
      '\\glll 한국어를 공부 \\\\\n' +
      '      hankwukelul kongpu \\\\\n' +
      '      Korean-ACC {} \\\\\n' +
      "\\trans `'\n" +
      '\\end{exe}'
    );
  });

  test('markdown 단일: 4행 표', () => {
    assert.equal(
      formatSingleGlossedExample(tokens, romas, gloss, 'markdown'),
      '| 한국어 |\n|---|\n| hankwuke |\n| Korean |'
    );
  });
});

// ===== 번역 행 =====
// 첫 예문은 글로스와 번역, 둘째는 번역만, 셋째는 둘 다 없음
const translated = [
  { tokens: ['저-는', '학생-입니다.'], romas: ['ce-nun', 'haksayng-ipnita.'], gloss: ['私-は', '学生-COP.DECL.POL'], translation: '私は学生です' },
  { tokens: ['영희가', '왔다'], romas: ['yenghuyka', 'wassta'], translation: ' 100% “sure” #1 & more ' },
  { tokens: ['나'], romas: ['na'] },
];

describe('번역 행 — 형식마다 맨 아래에 ‘ ’로', () => {
  test('Plain', () => {
    assert.equal(
      formatGlossedOutput(translated, 'plain', { numbered: true }),
      '(1) 저-는 학생-입니다.\nce-nun haksayng-ipnita.\n私-は 学生-COP.DECL.POL\n‘私は学生です’\n\n' +
        '(2) 영희가 왔다\nyenghuyka wassta\n‘100% “sure” #1 & more’\n\n' +
        '(3) 나\nna',
    );
  });

  test('TSV — 번역은 단어마다 나누지 않고 첫 칸(번호가 있으면 그다음 칸)에', () => {
    assert.equal(
      formatGlossedOutput(translated, 'gloss'),
      '저-는\t학생-입니다.\nce-nun\thaksayng-ipnita.\n私-は\t学生-COP.DECL.POL\n‘私は学生です’\n\n' +
        '영희가\t왔다\nyenghuyka\twassta\n‘100% “sure” #1 & more’\n\n' +
        '나\nna',
    );
    assert.match(formatGlossedOutput(translated, 'gloss', { numbered: true }), /\n\t‘私は学生です’\n/);
  });

  test("LaTeX — \\trans에 `…', 특수 문자 이스케이프, 없으면 채워 넣을 자리", () => {
    assert.equal(
      formatGlossedOutput(translated, 'latex'),
      [
        '\\begin{exe}',
        '\\ex',
        '\\glll 저-는 학생-입니다. \\\\',
        '      ce-nun haksayng-ipnita. \\\\',
        '      私-は 学生-COP.DECL.POL \\\\',
        "\\trans `私は学生です'",
        '\\ex',
        '\\gll 영희가 왔다 \\\\',
        '     yenghuyka wassta \\\\',
        "\\trans `100\\% ``sure'' \\#1 \\& more'",
        '\\ex',
        '\\gll 나 \\\\',
        '     na \\\\',
        "\\trans `'",
        '\\end{exe}',
      ].join('\n'),
    );
  });

  test('LaTeX — 겹치는 따옴표는 {}로 떼어 순서를 지킨다', () => {
    const latex = (translation) => formatGlossedOutput([{ tokens: ['가'], romas: ['ka'], translation }], 'latex');
    assert.ok(latex('“Go,” he said').includes("\\trans `{}``Go,'' he said'\n"));
    assert.ok(latex('He said “go”').includes("\\trans `He said ``go'''\n"));
  });

  test('Markdown — 표의 행이 되지 않게 빈 줄로 떼어 표 아래에', () => {
    assert.equal(
      formatGlossedOutput(translated, 'markdown'),
      '| 저-는 | 학생-입니다. |\n|---|---|\n| ce-nun | haksayng-ipnita. |\n| 私-は | 学生-COP.DECL.POL |\n\n‘私は学生です’\n\n' +
        '| 영희가 | 왔다 |\n|---|---|\n| yenghuyka | wassta |\n\n‘100% “sure” #1 & more’\n\n' +
        '| 나 |\n|---|\n| na |',
    );
  });

  test('예문 하나 — 전체 출력의 그 예문과 같다', () => {
    const [ex] = translated;
    for (const format of FORMATS) {
      assert.equal(
        formatSingleGlossedExample(ex.tokens, ex.romas, ex.gloss, format, { translation: ex.translation }),
        formatGlossedOutput([ex], format),
      );
    }
  });

  test('번역이 공백뿐이면 없는 것과 같다', () => {
    const blank = multi.map((ex) => ({ ...ex, translation: '  ' }));
    for (const format of FORMATS) assert.equal(formatGlossedOutput(blank, format), formatOutput(multi, format));
  });
});

describe('quoteTranslation — 따옴표 없이 적으면 감싸고, 직접 달았으면 그대로', () => {
  const quotes = {
    감싼다: {
      'I am a student.': '‘I am a student.’',
      '  私は学生です  ': '‘私は学生です’',
      "John didn't go": "‘John didn't go’",
      "In the '90s, he left": "‘In the '90s, he left’",
      '*He went': '‘*He went’',
    },
    '곧은 따옴표로 달았으면 둥글게': {
      "'I am a student.'": '‘I am a student.’',
      "Intended: 'Who left?'": 'Intended: ‘Who left?’',
      "'John didn't go'": "‘John didn't go’",
    },
    '문장 안의 따옴표는 번역을 감싼 것이 아니다': {
      'John’s ‘friend’ came': '‘John’s ‘friend’ came’',
      'He said “go”': '‘He said “go”’',
      '“Go,” he said.': '‘“Go,” he said.’',
      '「行く」と言った': '‘「行く」と言った’',
      '『雪国』を読んだ': '‘『雪国』を読んだ’',
    },
  };
  for (const [name, cases] of Object.entries(quotes)) {
    test(name, () => {
      for (const [input, expected] of Object.entries(cases)) assert.equal(quoteTranslation(input), expected);
    });
  }

  test('그대로 — 머리말이나 덧붙인 말은 따옴표 밖에 쓴다', () => {
    for (const text of [
      '‘I am a student.’',
      'Intended: ‘Who left?’',
      '(lit.) ‘ate the cigarette’',
      '‘A child and a teacher came.’ (modified from Choi 2010: (8))',
      '‘A’ / ‘B’',
      '“I am a student.”',
      '「私は学生です」（作例）',
    ]) {
      assert.equal(quoteTranslation(text), text);
    }
  });
});
