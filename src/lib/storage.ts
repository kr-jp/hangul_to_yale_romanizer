// localStorage 영속화 + 히스토리 CRUD — src/ui/state.js의 완전 이식 (설계 문서 §2.2)
// 키·검증·직렬화 형식을 바이트 단위로 동일하게 유지한다 (기존 사용자 데이터 보호)
import { parseGlosses, parseTranslations } from './glosses.ts';
import { splitLines } from './input-text.ts';
import type { Direction, HistoryItem, HistoryOpts, Lang, OutputFormat, Theme } from './types';

export const KEYS = {
  history: 'yaleHistoryV1',
  theme: 'yaleThemeV1',
  lang: 'yaleLangV1',
  format: 'yaleFormatV1',
  labial: 'yaleLabialV1',
  tabCopy: 'yaleTabCopyV1',
  keepHyphens: 'yaleKeepHyphenV1',
  userDict: 'yaleUserDictV1',
  dictRemember: 'yaleDictRememberV1',
  direction: 'yaleDirectionV1',
  draft: 'yaleDraftV1', // sessionStorage
} as const;

// 'gloss'(TSV)는 UI에서 제거됨(2026-06-12) — 구버전 localStorage·공유 URL의 'gloss'는 plain으로 폴백
const VALID_FORMATS = new Set<string>(['plain', 'latex', 'markdown']);
const VALID_LANGS = new Set<string>(['ja', 'ko']);
const VALID_THEMES = new Set<string>(['dark', 'light']);
const VALID_DIRECTIONS = new Set<string>(['h2y', 'y2h']);

const HIST_MAX = 50;
// 이보다 긴 입력은 히스토리에 남기지 않는다 — localStorage(약 5MB) 보호. 대용량 파일 변환은 기록 대상이 아님
export const HIST_TEXT_MAX = 50_000;
// 같은 편집 세션으로 보는 최대 간격 — 이보다 오래 손대지 않았으면 새 항목
const SESSION_GAP_MS = 10 * 60 * 1000;

// localStorage 접근은 실패할 수 있다(저장소 차단·용량 초과) — 설정이 유지되지 않을 뿐 앱은 계속 동작
function getItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function readSaved<T extends string>(key: string, valid: Set<string>, fallback: T): T {
  const v = getItem(key);
  return v && valid.has(v) ? (v as T) : fallback;
}

export function isValidFormat(v: unknown): v is OutputFormat {
  return typeof v === 'string' && VALID_FORMATS.has(v);
}

// 저장된 값이 없으면 시스템의 다크 모드 설정을 따른다 (index.html의 FOUC 방지 스크립트와 같은 규칙)
export function readTheme(): Theme {
  const system: Theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return readSaved<Theme>(KEYS.theme, VALID_THEMES, system);
}

export function writeTheme(theme: Theme): void {
  if (!VALID_THEMES.has(theme)) return;
  setItem(KEYS.theme, theme);
}

export function readLang(): Lang {
  return readSaved<Lang>(KEYS.lang, VALID_LANGS, 'ja');
}

export function writeLang(lang: Lang): void {
  if (!VALID_LANGS.has(lang)) return;
  setItem(KEYS.lang, lang);
}

// 변환 방향 — 다시 열어도 마지막에 쓰던 방향으로 (2026-11-12. 예전에는 항상 한글 → Yale로 돌아갔다)
export function readDirection(): Direction {
  return readSaved<Direction>(KEYS.direction, VALID_DIRECTIONS, 'h2y');
}

export function writeDirection(direction: Direction): void {
  if (!VALID_DIRECTIONS.has(direction)) return;
  setItem(KEYS.direction, direction);
}

export function readFormat(): OutputFormat {
  return readSaved<OutputFormat>(KEYS.format, VALID_FORMATS, 'plain');
}

export function writeFormat(fmt: OutputFormat): void {
  if (!VALID_FORMATS.has(fmt)) return;
  setItem(KEYS.format, fmt);
}

// h2y 양순음 뒤의 ㅜ를 u로 적기 — 기본 ON (Martin의 규칙), OFF면 wu. 논문의 표기를 정하는 설정이라 영속화 (2026-12-23)
export function readLabial(): boolean {
  return getItem(KEYS.labial) !== 'off';
}

export function writeLabial(on: boolean): void {
  setItem(KEYS.labial, on ? 'on' : 'off');
}

// タブ区切り(복사 시 공백→탭 치환) 설정 — 기본 ON. 취향 설정이라 영속화 (2026-06-12)
export function readTabCopy(): boolean {
  return getItem(KEYS.tabCopy) !== 'off';
}

export function writeTabCopy(on: boolean): void {
  setItem(KEYS.tabCopy, on ? 'on' : 'off');
}

// y2h 형태소 경계 '-' 표시 — 기본 OFF (Yale을 바로 읽는 것이 주목적이므로 먹었다). 영속화 (2026-10-10)
export function readKeepHyphens(): boolean {
  return getItem(KEYS.keepHyphens) === 'on';
}

export function writeKeepHyphens(on: boolean): void {
  setItem(KEYS.keepHyphens, on ? 'on' : 'off');
}

// ===== 사용자 사전 (2026-10) =====
// 저장 형식 {v: 2, segment: {...}, whole: {...}} — 형식 검증·Map 변환, 첫 배포 때의 v1(words·morphemes) 읽기는
// user-dict.ts(dictFromJSON)가 맡는다. 다음 저장 때 v2로 바뀐다
export function readUserDictRaw(): unknown {
  try {
    return JSON.parse(getItem(KEYS.userDict) || 'null');
  } catch {
    return null;
  }
}

export function writeUserDictRaw(data: { segment: Record<string, string>; whole: Record<string, string> }): boolean {
  return setItem(KEYS.userDict, JSON.stringify({ v: 2, ...data }));
}

// 후보 창의 '사전에 기억' 체크 — 기본 ON. 끄면 고친 내용은 이번 세션에만 적용
export function readDictRemember(): boolean {
  return getItem(KEYS.dictRemember) !== 'off';
}

export function writeDictRemember(on: boolean): void {
  setItem(KEYS.dictRemember, on ? 'on' : 'off');
}

// ===== 작업 중인 초안 =====
// 탭마다 따로 저장한다(sessionStorage) — 여러 탭에서 작업해도 서로 덮어쓰지 않는다.
// 새로고침하거나 브라우저가 탭을 되살리면 남아 있고, 탭을 닫으면 사라진다. 형식은 app-state.ts가 정한다
export function readDraftRaw(): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(KEYS.draft) || 'null');
  } catch {
    return null;
  }
}

export function writeDraftRaw(draft: object): boolean {
  try {
    sessionStorage.setItem(KEYS.draft, JSON.stringify(draft));
    return true;
  } catch {
    clearDraft(); // 저장하지 못했을 때 예전 초안이 남아 있으면 새로고침에서 옛 입력이 되살아난다
    return false;
  }
}

export function clearDraft(): void {
  try {
    sessionStorage.removeItem(KEYS.draft);
  } catch {
    // 저장소를 쓸 수 없으면 지울 것도 없다
  }
}

// ===== 히스토리 =====
// 구버전 데이터에 tags·direction이 없을 수 있음 → 읽기 측은 (h.tags || [])·historyDirection(h)로 방어
export function loadHistory(): HistoryItem[] {
  try {
    const parsed = JSON.parse(getItem(KEYS.history) || '[]') as unknown;
    // 손상된 저장값(비배열 JSON)이 .sort 크래시로 이어지지 않게 방어
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((raw) => {
      const item = normalizeHistoryItem(raw);
      return item ? [item] : [];
    });
  } catch {
    return [];
  }
}

// 저장된 항목 하나를 앱이 쓰는 형태로. 앱은 형식이 다른 항목을 만들지 않지만(확장 프로그램·손으로 고친 저장값),
// 하나라도 있으면 정렬·태그 집계·기록 드로어에서 예외가 나 앱이 뜨지 않았고 오류 화면의 다시 불러오기로도 돌아오지 않았다.
// id(숫자)·text(문자열)가 없으면 버리고, 나머지는 빠진 값을 기본값으로 채운다 (키 순서는 recordHistory가 만드는 것과 같게)
function normalizeHistoryItem(raw: unknown): HistoryItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const h = raw as Record<string, unknown>;
  if (typeof h.id !== 'number' || !Number.isFinite(h.id) || typeof h.text !== 'string') return null;
  const opts = (h.opts && typeof h.opts === 'object' ? h.opts : {}) as Record<string, unknown>;
  const glosses = parseGlosses(h.glosses);
  const translations = parseTranslations(h.translations);
  return {
    id: h.id,
    text: h.text,
    opts: { sep: typeof opts.sep === 'string' ? opts.sep : '', labial: opts.labial !== false },
    ...(h.direction === 'h2y' || h.direction === 'y2h' ? { direction: h.direction } : {}),
    ts: typeof h.ts === 'string' ? h.ts : '',
    pinned: h.pinned === true,
    tags: Array.isArray(h.tags) ? h.tags.filter((t): t is string => typeof t === 'string') : [],
    ...(Object.keys(glosses).length > 0 ? { glosses } : {}),
    ...(Object.keys(translations).length > 0 ? { translations } : {}),
  };
}

// 저장 실패(용량 초과 등) 시 고정하지 않은 가장 오래된 항목부터 줄여 재시도
export function saveHistory(arr: HistoryItem[]): void {
  let next = arr;
  while (!setItem(KEYS.history, JSON.stringify(next))) {
    const oldest = next.filter((h) => !h.pinned).pop();
    if (!oldest) {
      console.warn('[Yale] 히스토리를 저장하지 못했습니다');
      return;
    }
    next = next.filter((h) => h !== oldest);
  }
}

const byPinThenNewest = (a: HistoryItem, b: HistoryItem) =>
  Number(b.pinned) - Number(a.pinned) || b.id - a.id;

// 변환 방향. 방향을 저장하지 않던 구버전 항목은 텍스트로 추정 (한글이 있으면 h2y)
export function historyDirection(item: Pick<HistoryItem, 'text' | 'direction'>): Direction {
  if (item.direction === 'h2y' || item.direction === 'y2h') return item.direction;
  return /[ᄀ-ᇿ㄰-㆏가-힣]/.test(item.text) ? 'h2y' : 'y2h';
}

export interface HistoryDraft {
  text: string;
  opts: HistoryOpts;
  direction: Direction;
  // 이 텍스트의 줄에 붙은 글로스와 번역 (convert-pipeline collectShareGlosses·collectShareTranslations)
  glosses?: Record<string, string[]>;
  translations?: Record<string, string>;
}

type Annotations = Pick<HistoryItem, 'glosses' | 'translations'>;
const annotationKey = (h: Annotations | undefined) => JSON.stringify([h?.glosses, h?.translations]);

// 입력 기록 — 같은 편집 세션의 기록은 새 항목을 만들지 않고 그 항목을 갱신한다
// ('철수가', '철수가 학교에'처럼 타이핑 도중의 상태가 따로따로 쌓이던 문제 수정).
// sessionId = 이 세션에서 마지막으로 기록한 항목 id(없으면 null). 반환값을 다음 호출에 넘긴다.
// 세션은 결과를 사용한 시점(복사·다운로드·공유·방향 전환 등)에 호출 측이 null로 끊는다.
// commit = 결과를 사용한 시점의 기록 — 그때의 텍스트·옵션·글로스·번역이 그대로 남아야 한다
export function recordHistory(draft: HistoryDraft, sessionId: number | null, commit = false): number | null {
  const text = (draft.text || '').trim();
  if (!text) return null; // 입력을 비우면 세션 종료
  if (text.length > HIST_TEXT_MAX) return sessionId;
  const opts: HistoryOpts = { sep: draft.opts.sep, labial: draft.opts.labial };
  const optsKey = JSON.stringify(opts);
  const { glosses, translations } = draft;
  const annotations: Annotations = {
    ...(glosses && Object.keys(glosses).length > 0 ? { glosses } : {}),
    ...(translations && Object.keys(translations).length > 0 ? { translations } : {}),
  };
  const notes = annotationKey(annotations);
  const now = Date.now();
  let hist = loadHistory();
  // id는 생성 시각이자 식별자 — 같은 밀리초에 두 항목이 생겨도 겹치지 않게
  let id = Math.max(now, hist.reduce((m, h) => Math.max(m, h.id), 0) + 1);
  const session = sessionId === null ? undefined : hist.find((h) => h.id === sessionId);
  const sameInput = !!session && session.text === text && JSON.stringify(session.opts) === optsKey;
  const sameNotes = annotationKey(session) === notes;
  // 같은 텍스트에 글로스나 번역을 계속 붙이는 중이면 오래 쉬었다 이어도 같은 세션이다
  const continued = !!session && continuesSession(session, text, draft.direction, now, sameInput && !sameNotes);
  if (session && continued) {
    if (sameInput && sameNotes) return session.id;
    if (JSON.stringify(session.opts) === optsKey && isCutFrom(session, text, annotations)) {
      // 뒤에서부터 지우는 중이면 긴 쪽(직전 기록)을 남긴다. 그 상태로 결과를 사용했으면(복사 등) 사용한 짧은 쪽도
      // 새 항목으로 남긴다 — 예전에는 긴 쪽만 남아 실제로 복사한 텍스트가 기록에 없었다
      if (!commit) return session.id;
    } else {
      // 옵션만 바꾼 것도 갱신한다 — 예전에는 텍스트가 같으면 바꾸기 전 옵션이 남아, 복원하면 다른 표기가 나왔다
      hist = hist.filter((h) => h !== session);
      id = session.id;
    }
  }
  // 같은 텍스트·옵션·방향·글로스·번역의 기존 항목은 하나로 합치되 핀·태그는 이어받는다.
  // 글로스나 번역이 다르면 합치지 않는다 — 같은 문장을 글로스 없이 다시 입력해도 글로스를 붙여 둔 기록이 남는다
  const same = (h: HistoryItem) =>
    h.text === text &&
    historyDirection(h) === draft.direction &&
    JSON.stringify(h.opts) === optsKey &&
    annotationKey(h) === notes;
  const existing = hist.find(same);
  hist = hist.filter((h) => !same(h));
  const item: HistoryItem = {
    id,
    text,
    opts,
    direction: draft.direction,
    ts: new Date(now).toISOString(),
    pinned: existing?.pinned ?? false,
    tags: existing?.tags || [],
    ...annotations,
  };
  const pinned = hist.filter((h) => h.pinned);
  const others = hist.filter((h) => !h.pinned);
  (item.pinned ? pinned : others).unshift(item);
  // 비pinned만 50개 초과분 꼬리 제거 (pinned는 상한 면제)
  while (others.length > HIST_MAX) others.pop();
  saveHistory([...pinned, ...others].sort(byPinThenNewest));
  // 세션을 잇지 않고 기존 항목과 합쳤으면(기록에서 복원, 방향을 바꿨다 돌아옴, 같은 문장을 다시 입력) 세션을 시작하지 않는다 —
  // 그 항목에서 세션이 이어지면 다음 편집이 원래 기록을 덮어써 지웠다. 다음 편집은 새 항목이 된다
  return existing && !continued ? null : item.id;
}

// 세션 항목을 이어서 갱신해도 되는가 — 사용자가 고정·태그한 항목은 건드리지 않고,
// 전혀 다른 텍스트(전체 선택 후 새로 입력 등)면 새 항목으로 남긴다
function continuesSession(
  h: HistoryItem,
  text: string,
  direction: Direction,
  now: number,
  notesOnly: boolean, // 글로스나 번역만 달라졌다
): boolean {
  if (h.pinned || (h.tags || []).length > 0) return false;
  if (historyDirection(h) !== direction) return false;
  const last = Date.parse(h.ts);
  if (!Number.isFinite(last) || (now - last > SESSION_GAP_MS && !notesOnly)) return false;
  return sharedEdgeLength(h.text, text) * 2 >= Math.min(h.text.length, text.length);
}

// text가 h의 뒤를 지우기만 한 것인가 — 지운 뒤에 글로스나 번역을 고쳤으면 아니다 (고친 것을 기록해야 한다)
function isCutFrom(h: HistoryItem, text: string, now: Annotations): boolean {
  if (h.text === text || !h.text.startsWith(text)) return false;
  const direction = historyDirection(h);
  const original = splitLines(h.text, direction);
  // 줄마다 한 칸씩의 글로스와 번역 — 줄 텍스트가 객체의 속성 이름(constructor 등)과 같아도 되도록 제 속성만 읽는다
  const own = <T>(rows: Record<string, T> | undefined, line: string) =>
    rows && Object.hasOwn(rows, line) ? rows[line] : undefined;
  const cells = (a: Annotations, line: string) => [own(a.translations, line), ...(own(a.glosses, line) ?? [])];
  return splitLines(text, direction).every((line, i) => {
    const kept = cells(h, original[i]);
    return cells(now, line).every((cell, j) => !cell || cell === kept[j]);
  });
}

// 두 문자열의 공통 접두사 + 공통 접미사 길이 (겹치지 않게)
function sharedEdgeLength(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let p = 0;
  while (p < max && a[p] === b[p]) p++;
  let s = 0;
  while (s < max - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return p + s;
}

export function addTagToHistoryItem(id: number, tag: string): void {
  const t = (tag || '').trim();
  if (!t) return;
  const hist = loadHistory();
  const item = hist.find((h) => h.id === id);
  if (!item) return;
  if (!Array.isArray(item.tags)) item.tags = [];
  if (!item.tags.includes(t)) item.tags.push(t);
  saveHistory(hist);
}

export function removeTagFromHistoryItem(id: number, tag: string): void {
  const hist = loadHistory();
  const item = hist.find((h) => h.id === id);
  if (!item || !Array.isArray(item.tags)) return;
  item.tags = item.tags.filter((x) => x !== tag);
  saveHistory(hist);
}

// 모든 태그 (중복 제거, 빈도 내림차순 정렬)
export function getAllTags(): string[] {
  const counts = new Map<string, number>();
  for (const h of loadHistory()) {
    for (const t of h.tags || []) {
      counts.set(t, (counts.get(t) || 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}
