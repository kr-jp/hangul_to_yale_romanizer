// 원문과 글로스의 경계 기호가 맞는지 본다 — Leipzig 규칙 2: 형태소 경계 '-'와 접어 경계 '='는 원문과 글로스에
// 같은 수만큼, 같은 기호로 적는다 (haksayng=i-pnita / student=be-DECL). 알리기만 하고 글로스와 출력은 바꾸지 않는다.
// 다음은 알리지 않는다
// - 원문에 경계가 없는 단어: 한글 원문은 나누지 않고 글로스만 rice-ACC로 적는 일이 흔하다
// - 단어의 맨 앞뒤에 붙은 기호: 어미만 들 때 -ko를 CONN으로도 -CONN으로도 적는다
// - 비어 있거나 기호뿐인 글로스 (?, …)

export interface BoundaryMismatch {
  source: string; // 원문의 경계 기호를 차례로 (haksayng=i-pnita → '=-')
  gloss: string;
}

export function boundaryMismatch(source: string, gloss: string): BoundaryMismatch | null {
  if (!CONTENT.test(gloss)) return null;
  const marks = { source: boundaries(source), gloss: boundaries(gloss) };
  return marks.source === '' || marks.source === marks.gloss ? null : marks;
}

// 첫 글자부터 마지막 글자까지 (영형태 ∅도 글자로 친다)
const CONTENT = /[\p{L}\p{N}∅](?:[^]*[\p{L}\p{N}\p{M}∅])?/u;
// 글로스 칸에는 일본어 입력기의 전각 기호나 PDF에서 온 대시도 들어온다 — 보이는 대로 같은 기호로 센다
const HYPHENS = /[\u2010-\u2013\u2212\uFE63\uFF0D]/g;
const EQUALS = /\uFF1D/g;

function boundaries(text: string): string {
  const word = CONTENT.exec(text)?.[0] ?? '';
  return (word.replace(HYPHENS, '-').replace(EQUALS, '=').match(/-+|=+/g) ?? []).map((run) => run[0]).join('');
}
