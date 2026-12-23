// 글로스와 번역 데이터 — 키는 줄 텍스트(splitLines). 글로스는 단어마다 한 칸씩의 배열, 번역은 줄마다 하나

// 저장소·공유 링크에서 온 값에서 쓸 수 있는 항목만
export function parseGlosses(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([line, row]) =>
      Array.isArray(row) ? [[line, row.map((gloss) => String(gloss ?? ''))]] : [],
    ),
  );
}

export function parseTranslations(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, text]) => typeof text === 'string')) as Record<string, string>;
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
  if (before === after || glosses.size === 0) return { glosses, detached };
  const change = changedRange(before, after, caret);
  const { from, to, newTo } = changedLines(before, change);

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
  for (const line of linesIn(after, from, newTo)) {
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

// ===== 번역 =====
// 번역은 줄 전체에 붙으므로 줄을 고치는 동안 그 줄을 따라간다 — 오타 하나를 고칠 때마다 번역이 사라지면 쓸 수 없다.
// 다른 문장에 붙는 것보다는 빈칸이 낫다. 문장을 골라 다른 문장으로 바꾸거나, 있던 줄을 복사해 고치면 빈칸이 된다.
// 통째로 지운 줄의 번역은 남겨 두었다가 되돌리거나 다른 데에 붙여 넣으면 다시 보인다

// 보이는 번역이 제 것이 아닌 줄. 번역의 키가 줄 텍스트라서 똑같은 줄에는 같은 번역이 보인다. 다시 달라질 때까지 제 번역을
// 들고 있는다 — '철수가 갔다' 아래에 '철수가 갔다고 했다'를 쓰는 도중에 윗줄의 번역이 옮아 오지 않게
export interface DetachedTranslation {
  at: number; // 그 줄의 첫 글자 위치
  text: string | undefined; // undefined = 번역을 단 적이 없다 (빈 문자열은 지운 것)
}

export function carryTranslations(
  before: string,
  after: string,
  translations: Map<string, string>,
  detached: readonly DetachedTranslation[],
  caret: number,
): { translations: Map<string, string>; detached: readonly DetachedTranslation[] } {
  if (before === after || translations.size === 0) return { translations, detached };
  const change = changedRange(before, after, caret);
  const { from, to, newTo } = changedLines(before, change);
  // 한 글자씩 치거나 지운 것인가 — 한글은 글쇠 하나로 두 글자까지 바뀐다 (갇 → 가다). 붙여넣기·잘라내기·되돌리기는 아니다
  const isTyped = Math.max(change.oldEnd, change.newEnd) - change.start <= 2;

  // 고치기 전의 줄마다 제 번역과, 고친 뒤에 그 줄이 있는 곳. 지운 줄은 빠진다
  const held = new Map(detached.map((t) => [t.at, t]));
  const moved = rowsOf(before).flatMap((row) => {
    const at = followRow(before, row, change);
    const own = held.get(row.start);
    return at === null ? [] : [{ ...row, at, text: own ? own.text : translations.get(row.key), isShown: !own }];
  });
  // 고친 뒤의 줄마다 제 번역. 두 줄을 합쳤으면 번역도 잇는다
  let i = 0;
  const rows = rowsOf(after).map((row) => {
    const own: (string | undefined)[] = [];
    while (i < moved.length && moved[i].at < row.end) own.push(moved[i++].text);
    return { ...row, isNew: own.length === 0, text: joined(own) };
  });

  const next = new Map(translations);
  // 줄 하나를 쳐서 고친 것이면 번역을 새 줄로 옮긴다. 남겨 두면 치면서 거쳐 간 글마다 번역이 쌓여, 그 글을 새로 쳤을 때 나온다.
  // 한꺼번에 고치거나 두 줄을 합쳤으면 남겨 둔다 — 되돌리면 다시 쓴다. 다만 똑같던 줄이 화면에 남아 있으면 그 줄의 것만 남긴다
  const edited = moved.filter((row) => row.start >= from && row.end <= to);
  const one = edited.length === 1 ? edited[0] : null;
  if (one?.isShown && (isTyped || rows.some((row) => row.key === one.key))) next.delete(one.key);

  const parts = rows.filter((row) => row.start >= from && row.end <= newTo);
  const known = parts.map((row) => translations.get(row.key));
  const ends = joined([known[0], known[known.length - 1]]);
  if (one && parts.length > 1 && ends !== undefined && ends === one.text && !parts.some((row) => row.key === one.key)) {
    // 합친 두 줄을 그 자리에서 다시 나눴다 — 두 줄에 걸쳐 지운 것을 되돌렸으면 그 사이의 줄도 돌아온다
    parts.forEach((row, n) => (row.text = known[n]));
  } else {
    // 통째로 생긴 줄(붙여넣기)이나 한꺼번에 예전 글로 돌아온 줄(되돌리기)이면, 예전에 그 줄에 단 번역이 제 것이다.
    // 화면의 다른 줄을 복사한 줄이나, 쳐서 같아진 줄이면 아니다
    const back = parts.filter((row) => row.isNew || (!row.text && !isTyped));
    const kept = new Set(rows.filter((row) => !back.includes(row)).map((row) => row.key));
    for (const row of back) if (!kept.has(row.key)) row.text = next.get(row.key) ?? row.text;
  }

  // 똑같은 줄들에 보일 번역 — 이미 보이던 것, 없으면 먼저 나오는 줄의 것. 키를 복사하는 까닭은 carryGlosses와 같다
  for (const { key, text } of rows) if (text !== undefined && !next.get(key)) next.set(structuredClone(key), text);
  return {
    translations: next,
    detached: rows.flatMap(({ key, start, text }) => (text === next.get(key) ? [] : [{ at: start, text }])),
  };
}

// 여러 줄의 번역을 하나로. 번역을 단 적이 있는 줄이 없으면 undefined
function joined(texts: (string | undefined)[]): string | undefined {
  const own = texts.filter((text) => text !== undefined);
  return own.length > 0 ? [...new Set(own)].filter(Boolean).join(' ') : undefined;
}

// 사용자가 번역을 직접 고친 줄에 들고 있던 번역은 버린다 (dropDetached와 같은 까닭)
export function dropDetachedTranslations(
  text: string,
  lineKey: string,
  detached: readonly DetachedTranslation[],
): readonly DetachedTranslation[] {
  const starts = new Set(rowsOf(text).flatMap((row) => (row.key === lineKey ? [row.start] : [])));
  return detached.filter((t) => !starts.has(t.at));
}

// 고친 뒤 이 줄이 있는 곳 — 줄의 첫 글자나 끝 글자의 새 위치. 줄을 나누면 글자가 많이 남은 쪽을 따라간다.
// 다 지웠거나, 절반 넘는 글자를 다른 글자로 바꿨으면(다른 문장을 붙여 넣음) null
function followRow(text: string, { start, end }: Span, change: Change): number | null {
  const delta = change.newEnd - change.oldEnd;
  if (end <= change.start) return start;
  if (start >= change.oldEnd) return start + delta;
  const size = (from: number, to: number) => text.slice(from, to).replace(/\s/g, '').length;
  const head = size(start, change.start);
  const tail = size(change.oldEnd, end);
  const replaced = change.oldEnd > change.start && change.newEnd > change.start;
  if (replaced ? (head + tail) * 2 < size(start, end) : head + tail === 0) return null;
  return head >= tail ? start : end - 1 + delta;
}

// 빈 줄을 뺀 줄 — 키는 splitLines와 같은 줄 텍스트, start–end는 그 위치
interface Row extends Span {
  key: string;
}

function rowsOf(text: string): Row[] {
  const rows: Row[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    const key = line.trim();
    const start = offset + line.indexOf(key);
    if (key) rows.push({ key, start, end: start + key.length });
    offset += line.length + 1;
  }
  return rows;
}

// ===== 고친 자리 =====

// 고친 자리가 걸친 줄 — before[from, to)가 after[from, newTo)로 바뀌었다. 다른 줄은 키가 그대로다
function changedLines(before: string, change: Change): { from: number; to: number; newTo: number } {
  const from = change.start === 0 ? 0 : before.lastIndexOf('\n', change.start - 1) + 1;
  const lineEnd = before.indexOf('\n', change.oldEnd);
  const to = lineEnd < 0 ? before.length : lineEnd;
  return { from, to, newTo: to + change.newEnd - change.oldEnd };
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

// text[from, to)의 줄 — 키는 splitLines와 같은 줄 텍스트, start–end는 그 위치, words는 공백으로 나눈 단어의 위치
interface Line extends Span {
  key: string;
  words: Span[];
}

function linesIn(text: string, from: number, to: number): Line[] {
  const out: Line[] = [];
  let offset = from;
  for (const line of text.slice(from, to).split('\n')) {
    const words = [...line.matchAll(/\S+/g)].map((m) => ({
      start: offset + m.index,
      end: offset + m.index + m[0].length,
    }));
    if (words.length) out.push({ key: line.trim(), start: words[0].start, end: words[words.length - 1].end, words });
    offset += line.length + 1;
  }
  return out;
}
