// 줄머리의 번호 찾기 (Yale→한글) — 예문의 a. / (i), 대화의 A: 등. Yale 표기와 글자가 같아 그대로 변환하면 '아.', '(이)'가 된다.
// 한국어일 수도 있으므로(대화 자료의 a. kulay → 아. 그래) 글 안에 번호라는 근거가 있을 때만 번호로 본다:
// - 같은 모양의 앞뒤 번호로 시작하는 줄이 있다 — a.와 b., (i)와 (ii), A:와 B:
// - 괄호로 묶은 예문 번호 바로 뒤에 온 첫 번호 — (1) a.
// 번호로 본 표기는 그 글 전체에서 그대로 둔다 (본문에서 가리키는 '(a), (b)'도).
// 숫자에 붙은 글자(1a)는 그 낱말만 보고 알 수 있어 엔진이 판정한다 (y2h.js isNumberLabel)

// 한글로 변환되는 번호의 글자와, 그것이 번호라는 근거가 되는 앞뒤 번호. o(오)·u(으)까지 가는 번호는 드물고
// 앞뒤 번호가 쪽수의 p. 등과 겹치므로 보지 않는다
const NEIGHBOURS: Readonly<Record<string, readonly string[]>> = {
  a: ['b'],
  e: ['d', 'f'],
  i: ['ii', 'h', 'j'],
  ii: ['i', 'iii'],
  iii: ['ii', 'iv'],
};

// 여는 괄호, 한 글자나 로마 숫자(a'처럼 프라임이 붙기도 한다), 닫는 괄호나 마침표·쌍점.
// 전각 구두점과 쌍점은 뒤를 띄우지 않기도 한다 (a．Chelswu-ka, A：eti). 반각 괄호나 마침표에 글자가 바로 이어지면
// 번호가 아니라 낱말이다 — (i)na, e.cel
const LABEL = /^([(（[]?)([a-z]|[ivx]{2,3}|[A-Z]|[IVX]{2,3})['′’]*([）．：:]|[)\]](?![A-Za-z-])|\.(?![A-Za-z.-]))/;
const isNumber = (word: string) => /\p{Nd}/u.test(word) && !/\p{L}/u.test(word); // (1), 1., 01, (0.5)
// 괄호로 묶은 예문 번호 — (1), [12], (1'). 대화 전사에서 쉼의 길이를 적는 (0.5)는 아니다: (0.5) a. kulay → 아. 그래
const EXAMPLE_NUMBER = /^[(（[]\p{Nd}+['′’]?[)）\]]$/u;

// lines(splitLines)에서 번호로 볼 표기들 — a., (i), A:. 엔진의 labels 옵션으로 넘긴다
export function findLabels(lines: readonly string[]): string[] {
  const shapes = new Set<string>(); // 줄머리에 나온 번호의 모양과 글자 — 'a. b'
  const found = new Map<string, { shape: string; letter: string; opensExample: boolean }>();
  for (const line of lines) {
    let before = ''; // 바로 앞의 숫자
    for (const word of line.split(/\s+/, 4)) {
      const m = LABEL.exec(word);
      if (m) {
        const [label, open, letters, close] = m;
        const letter = letters.toLowerCase();
        const shape = open + (letters === letter ? 'a' : 'A') + close;
        shapes.add(`${shape} ${letter}`);
        // 소문자와 쌍점(a:)은 길게 끈 소리(아:)의 표기이기도 하므로 예문 번호 뒤라는 것만으로는 번호로 보지 않는다
        const opensExample = EXAMPLE_NUMBER.test(before) && (letter === 'a' || letter === 'i') && !/a[:：]/.test(shape);
        found.set(label, { shape, letter, opensExample: opensExample || !!found.get(label)?.opensExample });
        before = '';
      } else if (isNumber(word)) {
        before = word;
      } else {
        break;
      }
    }
  }
  return [...found]
    .filter(([, { shape, letter, opensExample }]) => {
      const near = NEIGHBOURS[letter];
      return !!near && (opensExample || near.some((n) => shapes.has(`${shape} ${n}`)));
    })
    .map(([label]) => label);
}
