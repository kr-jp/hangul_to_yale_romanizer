// 앱의 상태와 그 변화 (useReducer). 화면(App.tsx)과 떼어 두어 단위 테스트로 확인한다
import { collectShareGlosses, collectShareTranslations } from './convert-pipeline.ts';
import {
  carryGlosses,
  carryTranslations,
  dropDetached,
  dropDetachedTranslations,
  type DetachedGloss,
  type DetachedTranslation,
} from './glosses.ts';
import { normalizeInput, splitLines } from './input-text.ts';
import {
  historyDirection,
  isValidFormat,
  readDirection,
  readDraftRaw,
  readFormat,
  readKeepHyphens,
  readLabial,
  readTabCopy,
} from './storage.ts';
import { decodeShareState, sanitizeShareState } from './url-codec.ts';
import { EMPTY_DICT, applyChange, dictFromJSON, dictToJSON } from './user-dict.ts';
import type { DictChange, Direction, HistoryItem, OutputFormat, ShareState, UserDict } from './types';

export interface AppState {
  direction: Direction;
  input: string; // 현재 방향의 입력
  // 방향별 입력 보관 — 방향을 바꿔도 입력이 사라지지 않고, 돌아오면 복원된다 (활성 방향 값은 input이 원본)
  drafts: Record<Direction, string>;
  // 양순음 뒤의 u — 방향마다 따로. h2y는 ㅜ를 u로 적을지(OFF면 wu)이고 새 탭은 마지막에 고른 쪽으로 연다.
  // y2h는 u를 ㅜ로도 읽을지이고 늘 ON에서 시작한다 (OFF로 u로 적은 글을 읽으면 mul이 '믈'이 된다)
  labial: Record<Direction, boolean>;
  sepEnabled: boolean;
  sepChar: string; // raw 문자열 — 사용 시 .slice(0,1)
  interlinear: boolean;
  numbered: boolean;
  numberStart: number; // 첫 예문의 번호 — 논문의 예문 번호를 이어서 붙일 때
  format: OutputFormat;
  tabCopy: boolean; // タブ区切り — 복사할 때 공백을 탭으로 (기본 ON). 취향 설정이라 공유 URL에는 넣지 않는다
  keepHyphens: boolean; // y2h 형태소 경계 '-'·'='를 한글 출력에 남김 (기본 OFF)
  // 어절별로 고른 후보. 지금은 후보 선택을 사용자 사전에 기록하므로 예전 공유 URL의 `o`에서만 온다
  wordOverrides: Map<string, string>;
  // 이번 세션에만 적용하는 사전 항목 — '사전에 기억'을 끄고 고친 것, 공유 URL `u`로 받은 것. 저장된 사용자 사전보다 우선
  sessionDict: UserDict;
  glossEnabled: boolean;
  glosses: Map<string, string[]>; // 줄 텍스트(splitLines) → 단어별 글로스
  translations: Map<string, string>; // 줄 텍스트 → 번역. 글로스와 함께 glossEnabled로 켜고 끈다
  // 입력을 고치는 동안 잠시 자리를 잃은 글로스와 번역 (glosses.ts)
  detachedGlosses: readonly DetachedGloss[];
  detachedTranslations: readonly DetachedTranslation[];
  // 파일을 불러와 입력이 통째로 바뀌었으면 그 파일의 글과 바뀌기 전의 것 (LOAD_FILE·UNDO_FILE)
  fileUndo: { file: string; before: InputState } | null;
}

type InputState = Pick<
  AppState,
  'input' | 'glosses' | 'translations' | 'detachedGlosses' | 'detachedTranslations' | 'fileUndo'
>;

// 입력이 다른 글로 바뀌면 그 글에는 자리를 잃은 것도, 되돌릴 파일도 없다
const NEW_TEXT = { detachedGlosses: [], detachedTranslations: [], fileUndo: null };

export type OptionPatch = Partial<
  Pick<
    AppState,
    | 'interlinear'
    | 'numbered'
    | 'numberStart'
    | 'sepEnabled'
    | 'sepChar'
    | 'glossEnabled'
    | 'tabCopy'
    | 'keepHyphens'
  >
> & { labial?: boolean }; // 지금 방향의 것

export type AppAction =
  | { type: 'SET_INPUT'; value: string; caret: number } // caret = 고친 직후의 커서 위치
  | { type: 'LOAD_FILE'; text: string } // 입력 전체가 다른 내용으로 바뀐다 — 글로스를 이어받지 않는다
  | { type: 'UNDO_FILE' }
  | { type: 'SET_DIRECTION'; value: Direction }
  | { type: 'SET_OPTION'; patch: OptionPatch }
  | { type: 'SET_FORMAT'; value: OutputFormat }
  | { type: 'CHANGE_SESSION_DICT'; change: Partial<DictChange> }
  | { type: 'SET_GLOSS'; lineKey: string; tokenIndex: number; value: string }
  | { type: 'SET_TRANSLATION'; lineKey: string; value: string }
  | { type: 'RESTORE_HISTORY'; item: HistoryItem }
  | { type: 'APPLY_SHARE'; share: ShareState };

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_INPUT': {
      const { value, caret } = action;
      if (state.glosses.size === 0 && state.translations.size === 0) return { ...state, input: value };
      // 불러온 파일의 줄바꿈이 \r\n이어도 입력란은 \n으로 돌려주므로 맞춰서 비교한다
      const clean = (text: string) => normalizeInput(text, state.direction).replace(/\r\n?/g, '\n');
      const before = clean(state.input);
      const after = clean(value);
      const at = clean(value.slice(0, caret)).length;
      const words = carryGlosses(before, after, state.glosses, state.detachedGlosses, at);
      const lines = carryTranslations(before, after, state.translations, state.detachedTranslations, at);
      return {
        ...state,
        input: value,
        glosses: words.glosses,
        detachedGlosses: words.detached,
        translations: lines.translations,
        detachedTranslations: lines.detached,
      };
    }
    case 'LOAD_FILE': {
      const { input, glosses, translations, detachedGlosses, detachedTranslations, fileUndo } = state;
      const before = { input, glosses, translations, detachedGlosses, detachedTranslations, fileUndo };
      return {
        ...state,
        input: action.text,
        ...NEW_TEXT,
        fileUndo: input.trim() ? { file: action.text, before } : null,
      };
    }
    case 'UNDO_FILE': {
      if (!state.fileUndo) return state;
      const { before } = state.fileUndo;
      return {
        ...state,
        ...before,
        // 파일의 줄에 단 글로스와 번역도 남겨 둔다 — 그 파일을 다시 불러오면 이어서 쓴다
        glosses: new Map([...state.glosses, ...before.glosses]),
        translations: new Map([...state.translations, ...before.translations]),
      };
    }
    case 'SET_DIRECTION': {
      // 활성 방향 재선택 무시. 현재 입력을 보관하고 전환할 방향의 입력을 꺼낸다
      if (action.value === state.direction) return state;
      const drafts = { ...state.drafts, [state.direction]: state.input };
      return { ...state, direction: action.value, input: drafts[action.value], drafts, ...NEW_TEXT };
    }
    case 'RESTORE_HISTORY': {
      // 기록한 때의 방향·입력·옵션·글로스·번역으로. 지금 입력은 호출 측이 먼저 기록해 둔다 (App commitHistory)
      const { item } = action;
      const direction = historyDirection(item);
      const drafts =
        direction === state.direction ? state.drafts : { ...state.drafts, [state.direction]: state.input };
      const sep = item.opts.sep || '';
      // 글로스가 없는 기록이면 이 줄들에 붙여 둔 글로스를 그대로 둔다 — 다른 기록에 남아 있지 않을 수 있다
      const glosses = new Map(state.glosses);
      if (item.glosses) {
        for (const line of splitLines(item.text, direction)) glosses.delete(line);
        for (const [line, row] of Object.entries(item.glosses)) glosses.set(line, row);
      }
      const translations = new Map(state.translations);
      if (item.translations) {
        for (const line of splitLines(item.text, direction)) translations.delete(line);
        for (const [line, text] of Object.entries(item.translations)) translations.set(line, text);
      }
      return {
        ...state,
        direction,
        drafts,
        input: item.text,
        labial: { ...state.labial, [direction]: !!item.opts.labial },
        sepChar: sep,
        // 구분자를 쓴 기록이면 켜서 같은 결과를 재현 (빈 구분자는 켜짐·꺼짐 어느 쪽이든 결과가 같다)
        sepEnabled: sep ? true : state.sepEnabled,
        glossEnabled: item.glosses || item.translations ? true : state.glossEnabled,
        glosses,
        translations,
        ...NEW_TEXT,
      };
    }
    case 'SET_OPTION': {
      const { labial = state.labial[state.direction], ...patch } = action.patch;
      return { ...state, ...patch, labial: { ...state.labial, [state.direction]: labial } };
    }
    case 'SET_FORMAT':
      if (action.value === state.format) return state;
      return { ...state, format: action.value };
    case 'CHANGE_SESSION_DICT': {
      const next = applyChange(state.sessionDict, action.change);
      return next === state.sessionDict ? state : { ...state, sessionDict: next };
    }
    case 'SET_GLOSS': {
      // lineKey의 배열을 단어 수에 맞춰 채우거나 자른 뒤 [tokenIndex]에 기록
      const tokenCount = action.lineKey.split(/\s+/).filter(Boolean).length;
      if (action.tokenIndex < 0 || action.tokenIndex >= tokenCount) return state;
      const prev = state.glosses.get(action.lineKey) || [];
      const arr = Array.from({ length: tokenCount }, (_, i) => prev[i] ?? '');
      arr[action.tokenIndex] = action.value;
      const detached = state.detachedGlosses;
      return {
        ...state,
        glosses: new Map(state.glosses).set(action.lineKey, arr),
        detachedGlosses: detached.length
          ? dropDetached(normalizeInput(state.input, state.direction), action.lineKey, action.tokenIndex, detached)
          : detached,
      };
    }
    case 'SET_TRANSLATION': {
      const { lineKey, value } = action;
      const detached = state.detachedTranslations;
      return {
        ...state,
        translations: new Map(state.translations).set(lineKey, value),
        detachedTranslations: detached.length
          ? dropDetachedTranslations(normalizeInput(state.input, state.direction), lineKey, detached)
          : detached,
      };
    }
    case 'APPLY_SHARE': {
      // ShareState 전체를 한 번에 적용. 무효한 d·f는 지금 값을 유지
      const s = action.share;
      const direction = s.d === 'y2h' || s.d === 'h2y' ? s.d : state.direction;
      // 입력을 정리하는 규칙(normalizeInput)이 달랐던 때의 링크도 지금의 줄 텍스트로 찾을 수 있게 두 가지로 넣는다
      const byLine = <T>(rows: Record<string, T> = {}) =>
        new Map(Object.entries(rows).flatMap(([line, v]) => [[line, v], [normalizeInput(line, direction), v]] as const));
      return {
        direction,
        input: s.i || '',
        drafts: { h2y: '', y2h: '' },
        labial: { ...state.labial, [direction]: !!s.l },
        sepChar: s.s || '',
        sepEnabled: !!s.se,
        interlinear: !!s.il,
        numbered: !!s.n,
        numberStart: s.ns ?? 1,
        format: isValidFormat(s.f) ? s.f : state.format,
        tabCopy: state.tabCopy, // 공유 대상 아님 — 방문자 설정 유지
        keepHyphens: !!s.h,
        wordOverrides: new Map(Object.entries(s.o ?? {})),
        sessionDict: s.u ? dictFromJSON({ segment: s.u.s, whole: s.u.w }) : EMPTY_DICT,
        glossEnabled: !!s.ge,
        glosses: byLine(s.g),
        translations: byLine(s.t),
        ...NEW_TEXT,
      };
    }
  }
}

// Ctrl+Z로 파일을 불러오기 전으로 돌아갈 때인가 — 입력이 불러온 파일 그대로일 때. 브라우저의 실행 취소는 그 뒤에 친 것까지만
// 되돌리고 앱이 바꾼 입력에는 듣지 않는다. 입력란은 줄바꿈을 \n으로 돌려주므로 맞춰서 비교한다
export function canUndoFile({ input, fileUndo }: AppState): boolean {
  const lf = (text: string) => text.replace(/\r\n?/g, '\n');
  return !!fileUndo && lf(input) === lf(fileUndo.file);
}

// 지금 상태 → 공유 링크·백업·초안에 담는 형태. 기본값인 선택 키는 생략한다 (예전 링크와 같은 모양)
export function toShareState(
  state: AppState,
  part: { sep: string; glosses: Record<string, string[]>; translations: Record<string, string>; dict: UserDict },
): ShareState {
  const share: ShareState = {
    d: state.direction,
    i: state.input || '',
    l: state.labial[state.direction],
    s: part.sep,
    se: state.sepEnabled,
    il: state.interlinear,
    f: state.format,
    n: state.numbered,
  };
  if (state.numberStart !== 1) share.ns = state.numberStart;
  if (state.wordOverrides.size > 0) share.o = Object.fromEntries(state.wordOverrides);
  if (state.glossEnabled) share.ge = true;
  if (Object.keys(part.glosses).length > 0) share.g = part.glosses;
  if (Object.keys(part.translations).length > 0) share.t = part.translations;
  if (state.keepHyphens) share.h = true;
  if (part.dict.segment.size || part.dict.whole.size) {
    const { segment, whole } = dictToJSON(part.dict);
    share.u = {};
    if (part.dict.segment.size) share.u.s = segment;
    if (part.dict.whole.size) share.u.w = whole;
  }
  return share;
}

// ===== 초안 — 탭에 저장해 두는 작업 상태 (storage.ts readDraftRaw·writeDraftRaw) =====
// 공유 링크와 같은 형식에, 링크에는 없는 다른 방향의 입력과 양순음 설정을 더한다
export interface Draft {
  state: ShareState;
  other: string;
  otherLabial: boolean;
}

const OTHER: Record<Direction, Direction> = { h2y: 'y2h', y2h: 'h2y' };

export function toDraft(state: AppState): Draft {
  const other = OTHER[state.direction];
  const lines = [...splitLines(state.input, state.direction), ...splitLines(state.drafts[other], other)];
  return {
    state: toShareState(state, {
      sep: state.sepChar,
      glosses: collectShareGlosses(lines, state.glosses),
      translations: collectShareTranslations(lines, state.translations),
      dict: state.sessionDict,
    }),
    other: state.drafts[other],
    otherLabial: state.labial[other],
  };
}

function parseDraft(raw: unknown): Draft | null {
  const r = raw as Partial<Draft> | null;
  const state = sanitizeShareState(r?.state);
  return (
    state && {
      state,
      other: typeof r?.other === 'string' ? r.other : '',
      // 두 방향이 값 하나를 같이 쓰던 때의 초안에는 없다
      otherLabial: typeof r?.otherLabial === 'boolean' ? r.otherLabial : state.l,
    }
  );
}

// 앱을 열 때의 상태. 처음 여는 공유 링크가 있으면 그 내용, 아니면 이 탭에서 하던 작업.
// 링크는 적용한 뒤에도 주소창에 남으므로, 새로고침한 경우(linkApplied)에는 그 뒤에 고친 초안이 우선한다
export function initAppState(link: { search: string; hash: string; linkApplied: boolean }): AppState {
  const base: AppState = {
    direction: readDirection(),
    input: '',
    drafts: { h2y: '', y2h: '' },
    labial: { h2y: readLabial(), y2h: true },
    sepEnabled: false,
    sepChar: '',
    interlinear: true,
    numbered: false,
    numberStart: 1,
    format: readFormat(),
    tabCopy: readTabCopy(),
    keepHyphens: readKeepHyphens(),
    wordOverrides: new Map(),
    sessionDict: EMPTY_DICT,
    glossEnabled: false,
    glosses: new Map(),
    translations: new Map(),
    ...NEW_TEXT,
  };
  const draft = parseDraft(readDraftRaw());
  const share = link.linkApplied && draft ? null : decodeShareState(link.search, link.hash);
  if (share) return appReducer(base, { type: 'APPLY_SHARE', share });
  if (!draft) return base;
  const restored = appReducer(base, { type: 'APPLY_SHARE', share: draft.state });
  const other = OTHER[restored.direction];
  return {
    ...restored,
    drafts: { ...restored.drafts, [other]: draft.other },
    labial: { ...restored.labial, [other]: draft.otherLabial },
  };
}
