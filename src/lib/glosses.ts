// 글로스 데이터 — 줄 텍스트(splitLines)를 키로, 단어마다 한 칸씩의 배열

// 저장소·공유 링크에서 온 값에서 쓸 수 있는 항목만
export function parseGlosses(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([line, row]) =>
      Array.isArray(row) ? [[line, row.map((gloss) => String(gloss ?? ''))]] : [],
    ),
  );
}

// ===== 이어받기 =====
// 줄을 고치면 키가 달라진다. 고친 자리 밖의 단어와, 문장부호·하이픈만 달라진 단어는 같은 단어로 보고 글로스를 새 줄로 옮긴다.
// 글자가 달라진 단어에는 붙이지 않는다 — 틀린 글로스보다 빈칸이 낫다.
// 고치기 전 줄의 글로스는 지우지 않으므로, 되돌리기로 그 줄로 돌아오면 다시 보인다

// 글자는 남아 있지만 지금은 화면에 없는 글로스. 글자의 위치(start–end)를 따라가다가 자리가 생기면 다시 붙인다
// - '밥을' 바로 앞에 새 단어를 쓰면 띄어 쓸 때까지 '맛있는밥을'이라는 한 단어다
// - 고치다가 다른 줄과 똑같은 줄이 되면 그 줄의 글로스를 함께 쓴다 (글로스의 키는 줄 텍스트다)
export interface DetachedGloss {
  start: number;
  end: number;
  gloss: string;
}

interface Change {
  start: number; // before[start, oldEnd)가 after[start, newEnd)로 바뀌었다
  oldEnd: number;
  newEnd: number;
}

// before·after는 normalizeInput을 거친 입력 전체(줄바꿈은 \n), caret은 고친 직후 after에서의 커서 위치
export function carryGlosses(
  before: string,
  after: string,
  glosses: Map<string, string[]>,
  detached: readonly DetachedGloss[],
  caret: number,
): { glosses: Map<string, string[]>; detached: readonly DetachedGloss[] } {
  if (before === after) return { glosses, detached };
  const change = changedRange(before, after, caret);

  // 고친 자리가 걸친 줄만 본다. 다른 줄은 키가 그대로다
  const from = change.start === 0 ? 0 : before.lastIndexOf('\n', change.start - 1) + 1;
  const lineEnd = before.indexOf('\n', change.oldEnd);
  const to = lineEnd < 0 ? before.length : lineEnd;

  const attached: DetachedGloss[] = [];
  for (const line of linesIn(before, from, to)) {
    const row = glosses.get(line.key);
    // 빈칸도 옮긴다 — 지운 글로스가, 예전에 쓴 줄로 돌아왔을 때 되살아나지 않게
    if (row) line.words.forEach((w, i) => attached.push({ ...w, gloss: row[i] ?? '' }));
  }
  const moved = [...detached, ...attached].flatMap((g) => moveWith(g, before, after, change) ?? []);

  const untouched = [before.slice(0, from), before.slice(to)];
  const next = new Map(glosses);
  const placed = new Set<DetachedGloss>();
  const seen = new Set<string>();
  for (const line of linesIn(after, from, to + change.newEnd - change.oldEnd)) {
    const known = next.get(line.key);
    // 화면에 똑같은 줄이 또 있으면 그 줄의 글로스는 바꾸지 않고 빈칸만 채운다
    const shared =
      !!known && (seen.has(line.key) || untouched.some((part) => part.split('\n').some((l) => l.trim() === line.key)));
    seen.add(line.key);
    const row = line.words.map((w, i) => {
      const own = moved.find((g) => isOn(after, g, w));
      const gloss = (shared && known[i]) || (own?.gloss ?? known?.[i] ?? '');
      if (own?.gloss === gloss) placed.add(own);
      return gloss;
    });
    // 키는 복사해 둔다 — 잘라 낸 문자열은 원래 문자열을 메모리에 붙들어, 글자를 칠 때마다 입력 전체가 쌓인다
    if (known || row.some(Boolean)) next.set(structuredClone(line.key), row);
  }
  return { glosses: next, detached: moved.filter((g) => g.gloss && !placed.has(g)) };
}

// 사용자가 글로스를 직접 고친 단어를 따라가던 글로스는 버린다 — 다음에 입력을 고칠 때 예전 값으로 돌아가지 않게
export function dropDetached(
  text: string,
  lineKey: string,
  tokenIndex: number,
  detached: readonly DetachedGloss[],
): readonly DetachedGloss[] {
  const words = linesIn(text, 0, text.length).flatMap((line) => (line.key === lineKey ? [line.words[tokenIndex]] : []));
  return detached.filter((g) => !words.some((w) => isOn(text, g, w)));
}

// 커서 뒤는 고치지 않은 글자다. 앞뒤의 같은 글자만 비교하면 '배를 타고 배를 먹었다'에서 앞의 '배를 타고 '를 지웠을 때
// 뒤의 '배를'이 지워진 것으로 보인다. 커서로 설명되지 않으면(되돌리기 등) 앞뒤의 같은 부분을 뺀 나머지로 본다
function changedRange(before: string, after: string, caret: number): Change {
  let tail = before.endsWith(after.slice(caret)) ? after.length - caret : 0;
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter - tail && before[start] === after[start]) start++;
  while (tail < shorter - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return { start, oldEnd: before.length - tail, newEnd: after.length - tail };
}

// 글로스가 붙은 글자의 새 위치. 글자가 바뀌었으면 null
function moveWith(g: DetachedGloss, before: string, after: string, { start, oldEnd, newEnd }: Change): DetachedGloss | null {
  if (g.end <= start) return g;
  const delta = newEnd - oldEnd;
  if (g.start >= oldEnd) return { ...g, start: g.start + delta, end: g.end + delta };
  const moved = { ...g, start: Math.min(g.start, start), end: Math.max(g.end + delta, newEnd) };
  return sameWord(before, g, after, moved) ? core(after, moved) : null;
}

// 앞뒤의 문장부호를 뺀 자리 — '먹었다.'을 '먹었다 .'로 띄어 써도 글로스가 글자를 따라가게
function core(text: string, g: DetachedGloss): DetachedGloss {
  const m = /[\p{L}\p{N}](?:[^]*[\p{L}\p{N}])?/u.exec(text.slice(g.start, g.end));
  return m ? { ...g, start: g.start + m.index, end: g.start + m.index + m[0].length } : g;
}

interface Span {
  start: number;
  end: number;
}

// 글자(문자·숫자)가 같으면 같은 단어 — '먹었다'와 '먹었다.', haksayngi와 haksayng-i. 기호뿐이면 그대로 비교
function sameWord(a: string, x: Span, b: string, y: Span): boolean {
  return letters(a.slice(x.start, x.end)) === letters(b.slice(y.start, y.end));
}

// 글로스 g가 지금 단어 w의 것인가
const isOn = (text: string, g: Span, w: Span): boolean =>
  w.start <= g.start && g.end <= w.end && sameWord(text, g, text, w);

const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase() || s;

// text[from, to)의 줄 — 키는 splitLines와 같은 줄 텍스트, words는 공백으로 나눈 단어의 위치
function linesIn(text: string, from: number, to: number): { key: string; words: Span[] }[] {
  const out: { key: string; words: Span[] }[] = [];
  let offset = from;
  for (const line of text.slice(from, to).split('\n')) {
    const words = [...line.matchAll(/\S+/g)].map((m) => ({
      start: offset + m.index,
      end: offset + m.index + m[0].length,
    }));
    if (words.length) out.push({ key: line.trim(), words });
    offset += line.length + 1;
  }
  return out;
}
